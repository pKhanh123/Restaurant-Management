import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { prismaTest, truncateAllTables } from '../helpers/database';
import { bearer, createCashTraceFixture } from '../helpers/cash-trace-fixture';
const invoice = (id: number) => '/api/orders/invoices/' + id;
const reverse = (id: number) => '/api/cashbook/vouchers/' + id + '/source';
const dayOf = (d: Date) => new Date(+d + 7 * 3600000).toISOString().slice(0, 10);
describe('sales reconciliation, real POS receipts, deposits and drawer', () => {
  beforeEach(truncateAllTables);
  afterAll(() => prismaTest.$disconnect());
  it('200k bank deposit + 300k at POS pays 500k while the physical drawer increases by only 300k; IDs round trip', async () => {
    const f = await createCashTraceFixture('fixture-only-password');
    const get = (p: string) => request(app).get(p).set('Authorization', f.auth);
    const detail = (await get(invoice(f.order.id)).expect(200)).body.data.invoice;
    expect(detail.paidAmount).toBe(500000);
    expect(detail.reconciliation.totals).toEqual({
      invoiceAmount: 500000,
      directReceived: 300000,
      depositApplied: 200000,
      refundDue: 0,
      refunded: 0,
      netReceived: 500000,
      outstanding: 0
    });
    expect(detail.reconciliation.issues).toEqual([]);
    expect(detail.reconciliation.entries).toEqual(expect.arrayContaining([expect.objectContaining({
      kind: 'PAYMENT',
      amount: 300000,
      voucher: {
        id: f.cashVoucher.id,
        code: f.cashVoucher.code
      }
    }), expect.objectContaining({
      kind: 'DEPOSIT_APPLIED',
      amount: 200000,
      voucher: null
    }), expect.objectContaining({
      kind: 'DEPOSIT_RECEIVED',
      amount: 200000,
      voucher: {
        id: f.bankVoucher.id,
        code: f.bankVoucher.code
      }
    })]));
    const orders = [{
      id: f.order.id,
      code: f.order.code
    }];
    expect((await get(reverse(f.cashVoucher.id))).body.data).toMatchObject({
      orders,
      reservation: null,
      reason: null
    });
    expect((await get(reverse(f.bankVoucher.id))).body.data).toMatchObject({
      orders,
      reservation: {
        id: f.reservation.id,
        code: f.reservation.code
      }
    });
    const day = (await get('/api/cashbook/reconciliation?date=' + dayOf(f.order.createdAt)).expect(200)).body.data;
    expect(day).toMatchObject({
      issues: [],
      invoiceSummary: {
        invoiceCount: 1,
        invoiceAmount: 500000,
        directReceived: 300000,
        depositApplied: 200000,
        refunded: 0,
        netReceived: 500000,
        outstanding: 0,
        unverifiedCount: 0
      }
    });
    expect((await get('/api/orders/invoices')).body.data.summary.totalPaid).toBe(500000);
    expect((await get('/api/orders/invoices/export?format=csv')).text).toContain(',500000,500000');
    const shift = (await get('/api/cashbook/drawer-shifts/' + f.shiftId)).body.data;
    expect(shift.shift).toMatchObject({
      cashReceipts: 300000,
      openingFloat: 100000,
      expectedCash: 400000
    });
    expect(shift.vouchers.items.map((v: {
      id: number;
    }) => v.id)).toEqual([f.cashVoucher.id]);
    expect(f.bankVoucher.drawerShiftId).toBeNull();
    await request(app).post('/api/orders/' + f.order.id + '/pay').set('Authorization', f.auth).send({
      paymentMethod: 'CASH'
    }).expect(409);
    expect(await prismaTest.cashVoucher.count()).toBe(2);
  });
  it('refunds only actual cash, not the amount due, returns to its invoice, and does not make the invoice unpaid', async () => {
    const f = await createCashTraceFixture('fixture-only-password');
    const ret = await prismaTest.orderReturn.create({
      data: {
        orderId: f.order.id,
        returnCode: 'HH-TRACE',
        status: 'COMPLETED',
        totalRefundDue: 100000,
        refundedAmount: 80000,
        refundMethod: 'CASH',
        financialAccountId: f.cash.id,
        completedAt: new Date()
      }
    });
    const cat = await prismaTest.cashFlowCategory.findUniqueOrThrow({
      where: {
        code: 'CUSTOMER_REFUND'
      }
    });
    const v = await prismaTest.cashVoucher.create({
      data: {
        code: 'PC-TRACE',
        sourceKey: 'SALES_RETURN_REFUND:' + ret.id,
        sourceTransactionId: ret.id,
        sourceType: 'SALES_RETURN_REFUND',
        direction: 'PAYMENT',
        status: 'POSTED',
        accountId: f.cash.id,
        categoryId: cat.id,
        createdByUserId: f.admin.id,
        amount: 80000,
        paymentMethod: 'CASH',
        occurredAt: new Date()
      }
    });
    const get = (p: string) => request(app).get(p).set('Authorization', f.auth);
    const rec = (await get(invoice(f.order.id))).body.data.invoice.reconciliation;
    expect(rec.totals).toMatchObject({
      refundDue: 100000,
      refunded: 80000,
      netReceived: 420000,
      outstanding: 0
    });
    expect(rec.entries).toContainEqual(expect.objectContaining({
      kind: 'SALES_REFUND',
      voucher: {
        id: v.id,
        code: v.code
      }
    }));
    expect((await get(reverse(v.id))).body.data.orders).toEqual([{
      id: f.order.id,
      code: f.order.code
    }]);
  });
  it('detects amount mismatch, orphan and missing after activation, never links handwritten references or recreates a voucher', async () => {
    const f = await createCashTraceFixture('fixture-only-password');
    const get = (p: string) => request(app).get(p).set('Authorization', f.auth);
    await prismaTest.cashVoucher.update({
      where: {
        id: f.cashVoucher.id
      },
      data: {
        amount: 299000
      }
    });
    const row = {
      accountId: f.cash.id,
      categoryId: f.cashVoucher.categoryId,
      createdByUserId: f.admin.id,
      amount: 300000,
      paymentMethod: 'CASH',
      occurredAt: new Date(),
      direction: 'RECEIPT'
    } as const;
    const orphan = await prismaTest.cashVoucher.create({
      data: {
        ...row,
        code: 'PT-NGUON',
        sourceKey: 'ORDER_PAYMENT:2000000000',
        sourceType: 'ORDER_PAYMENT',
        sourceTransactionId: 2000000000,
        sourceCode: f.order.code
      }
    });
    const manual = await prismaTest.cashVoucher.create({
      data: {
        ...row,
        code: 'PT-TAY',
        sourceKey: 'MANUAL:TAY',
        sourceType: 'MANUAL',
        sourceInvoiceNumber: f.order.code,
        sourceCode: f.order.code
      }
    });
    expect((await get(reverse(manual.id))).body.data.orders).toEqual([]);
    expect((await get(reverse(orphan.id))).body.data.orders).toEqual([]);
    const newOrder = await prismaTest.order.create({
      data: {
        code: 'HD-THIEU',
        orderType: 'TAKE_AWAY',
        paymentStatus: 'PAID',
        totalAmount: 45000,
        vatAmount: 0,
        finalAmount: 45000
      }
    });
    const payment = await prismaTest.orderPaymentTransaction.create({
      data: {
        orderId: newOrder.id,
        status: 'SUCCESS',
        amount: 40000,
        paymentMethod: 'CASH',
        confirmedAt: new Date(),
        financialAccountId: f.cash.id
      }
    });
    const before = await prismaTest.cashVoucher.count();
    const path = '/api/cashbook/reconciliation?date=' + dayOf(newOrder.createdAt);
    const rec = (await get(path).expect(200)).body.data;
    expect(rec.issues).toEqual(expect.arrayContaining([expect.objectContaining({
      code: 'AMOUNT_MISMATCH',
      voucherId: f.cashVoucher.id
    }), expect.objectContaining({
      code: 'ORPHAN_VOUCHER',
      voucherId: orphan.id
    }), expect.objectContaining({
      code: 'MISSING_VOUCHER',
      sourceTransactionId: payment.id
    }), expect.objectContaining({
      code: 'PAID_EVIDENCE_GAP',
      orderId: newOrder.id
    })]));
    expect(rec.invoiceSummary).toMatchObject({
      outstanding: null,
      unverifiedCount: 1
    });
    expect((await get(invoice(newOrder.id))).body.data.invoice).toMatchObject({
      paidAmount: 40000,
      reconciliation: {
        totals: {
          outstanding: null
        }
      }
    });
    expect((await get('/api/orders/invoices?search=HD-THIEU')).body.data.summary.totalPaid).toBe(40000);
    await get(path).expect(200);
    expect(await prismaTest.cashVoucher.count()).toBe(before);
  });
  it('resolves counterpart across a Vietnam midnight; no false missing before activation or for pending, historical code never joins', async () => {
    const f = await createCashTraceFixture('fixture-only-password'),
      get = (p: string) => request(app).get(p).set('Authorization', f.auth);
    const justBefore = new Date('2026-09-01T16:59:59.999Z'),
      justAfter = new Date('2026-09-01T17:00:00Z');
    await prismaTest.cashbookSetting.update({
      where: {
        id: 1
      },
      data: {
        activatedAt: justBefore
      }
    });
    const expectedId = f.cashVoucher.sourceTransactionId!;
    await prismaTest.orderPaymentTransaction.update({
      where: {
        id: expectedId
      },
      data: {
        confirmedAt: justBefore
      }
    });
    await prismaTest.cashVoucher.update({
      where: {
        id: f.cashVoucher.id
      },
      data: {
        occurredAt: justAfter,
        sourceTransactionId: null
      }
    });
    await prismaTest.orderPaymentTransaction.create({
      data: {
        orderId: f.order.id,
        amount: 100,
        paymentMethod: 'CASH',
        status: 'SUCCESS',
        confirmedAt: new Date(+justBefore - 1)
      }
    });
    await prismaTest.orderPaymentTransaction.create({
      data: {
        orderId: f.order.id,
        amount: 111,
        paymentMethod: 'CASH',
        status: 'PENDING',
        createdAt: justAfter
      }
    });
    const historical = await prismaTest.order.create({
      data: {
        code: 'HD-PRE-QUY',
        orderType: 'TAKE_AWAY',
        paymentStatus: 'PAID',
        status: 'COMPLETED',
        totalAmount: 17000,
        vatAmount: 0,
        finalAmount: 17000,
        createdAt: new Date(+justBefore - 86400000),
        paidAt: new Date(+justBefore - 1000)
      }
    });
    const legacy = (await get(invoice(historical.id)).expect(200)).body.data.invoice;
    expect(legacy.paidAmount).toBe(0);
    expect(legacy.reconciliation).toMatchObject({
      totals: {
        outstanding: null
      },
      issues: []
    });
    const legacyDay = (await get('/api/cashbook/reconciliation?date=' + dayOf(historical.createdAt))).body.data;
    expect(legacyDay).toMatchObject({
      invoiceSummary: {
        unverifiedCount: 1,
        outstanding: null
      },
      issues: []
    });
    for (const day of ['2026-09-01', '2026-09-02']) {
      const issues=(await get('/api/cashbook/reconciliation?date=' + day).expect(200)).body.data.issues;
      expect(issues).toEqual([expect.objectContaining({code:'POSTING_DAY_MISMATCH',voucherId:f.cashVoucher.id})]);
    }
    expect((await get(reverse(f.cashVoucher.id))).body.data.orders[0].id).toBe(f.order.id);
    // Reject a stored ID that disagrees with its typed key rather than opening a different document.
    await prismaTest.cashVoucher.update({
      where: {
        id: f.cashVoucher.id
      },
      data: {
        sourceTransactionId: expectedId + 1
      }
    });
    expect((await get(reverse(f.cashVoucher.id))).body.data.orders).toEqual([]);
  });
  it('requires staff finance role for both read routes and rejects invalid dates', async () => {
    const f = await createCashTraceFixture('fixture-only-password');
    const kitchen = await prismaTest.user.create({
      data: {
        username: 'trace-kitchen',
        passwordHash: 'fixture',
        name: 'Bếp',
        role: 'KITCHEN'
      }
    });
    const cashier=await prismaTest.user.create({data:{username:'trace-cashier',passwordHash:'fixture',name:'Thu ngân',role:'CASHIER'}});
    for (const path of [invoice(f.order.id), reverse(f.cashVoucher.id), '/api/cashbook/reconciliation?date=2026-12-24']) {
      await request(app).get(path).set('Authorization',bearer(cashier)).expect(200);
      await request(app).get(path).expect(401);
      await request(app).get(path).set('Authorization', bearer(kitchen)).expect(403);
    }
    await request(app).get('/api/cashbook/reconciliation?date=2026-02-30').set('Authorization', f.auth).expect(400);
    await request(app).get(reverse(999999999999)).set('Authorization', f.auth).expect(400);
    await request(app).get(reverse(2147483640)).set('Authorization', f.auth).expect(404);
  });
  it('flags historic over-refunds on the refund date and invoice, without creating money or a balancing voucher',async()=>{
    const f=await createCashTraceFixture('fixture-only-password');
    const yesterday = new Date(Date.now()-86400000);
    await prismaTest.order.update({where:{id:f.order.id},data:{createdAt:yesterday}});
    const ret=await prismaTest.orderReturn.create({data:{orderId:f.order.id,returnCode:'LEGACY-OVER-REFUND',status:'COMPLETED',totalRefundDue:600000,refundedAmount:500001,refundMethod:'CASH',completedAt:new Date()}});
    const get=(p:string)=>request(app).get(p).set('Authorization',f.auth);
    const docs=await prismaTest.cashVoucher.count();
    const invoiceData=(await get(invoice(f.order.id)).expect(200)).body.data.invoice.reconciliation;
    expect(invoiceData.reservationId).toBe(f.reservation.id);
    expect(invoiceData.issues).toContainEqual(expect.objectContaining({code:'REFUND_EXCEEDS_VERIFIED_CREDIT',orderId:f.order.id}));
    const daily=(await get('/api/cashbook/reconciliation?date='+dayOf(ret.completedAt!)).expect(200)).body.data;
    expect(daily.issues.filter((i:{code:string})=>i.code==='REFUND_EXCEEDS_VERIFIED_CREDIT')).toEqual([expect.objectContaining({orderId:f.order.id})]);
    expect(await prismaTest.cashVoucher.count()).toBe(docs);
  });

});
