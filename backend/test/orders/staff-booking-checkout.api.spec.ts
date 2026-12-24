import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app';
import { bearer } from '../helpers/cash-trace-fixture';
import { prismaTest, truncateAllTables } from '../helpers/database';

describe('staff POS booking checkout', () => {
  beforeEach(truncateAllTables);
  async function fixture() {
    const start = new Date(Date.now() - 3600000);
    const admin = await prismaTest.user.create({ data: { username: 'booking-admin', name: 'Admin', role: 'ADMIN', passwordHash: 'x' } });
    const cashier = await prismaTest.user.create({ data: { username: 'booking-cashier', name: 'Thu ngân', role: 'CASHIER', passwordHash: 'x' } });
    const kitchen = await prismaTest.user.create({ data: { username: 'booking-kitchen', name: 'Bếp', role: 'KITCHEN', passwordHash: 'x' } });
    const cash = await prismaTest.financialAccount.update({ where: { code: 'CASH' }, data: { openingAt: start } });
    const bank = await prismaTest.financialAccount.create({ data: { code: 'POS-BOOKING-BANK', name: 'Ngân hàng', type: 'BANK', openingAt: start } });
    await prismaTest.cashbookSetting.update({ where: { id: 1 }, data: { activatedAt: start } });
    const customer = await prismaTest.customer.create({ data: { code: 'BK-POS-1', name: 'Khách đã đặt' } });
    const other = await prismaTest.customer.create({ data: { code: 'BK-POS-2', name: 'Khách khác' } });
    const table = await prismaTest.diningTable.create({ data: { tableNumber: 20, capacity: 4, qrCodeToken: 'QR-POS-20' } });
    const otherTable = await prismaTest.diningTable.create({ data: { tableNumber: 21, capacity: 4, qrCodeToken: 'QR-POS-21' } });
    const reservation = await prismaTest.reservation.create({ data: { code: 'POS-BK-20', accessToken: 'pos-booking-only-token-12345678901234',
      customerId: customer.id, contactName: customer.name, contactPhone: '0900000000', scheduledAt: new Date(), partySize: 2,
      depositAmount: 200000, depositStatus: 'WAITING_CONFIRMATION', status: 'PENDING_DEPOSIT' } });
    const cat = await prismaTest.category.create({ data: { name: 'Món test POS' } });
    const menu = await prismaTest.menuItem.create({ data: { categoryId: cat.id, name: 'Set test POS', basePrice: 150000, sku: 'SET-POS', trackStock: false } });
    const auth = bearer(cashier);
    const staffPost = (path: string, body: object, as = auth) => request(app).post(path).set('Authorization', as).send(body);
    await staffPost(`/api/reservations/${reservation.id}/deposit/confirm`, { amount: 200000, paymentMethod: 'BANK_TRANSFER', financialAccountId: bank.id, externalReference: 'COC-POS-20' }).expect(200);
    await staffPost(`/api/reservations/${reservation.id}/check-in`, { tableId: table.id }).expect(200);
    const create = (extra: Record<string, unknown> = {}, as = auth) => staffPost('/api/orders', {
      orderType: 'DINE_IN', tableId: table.id, items: [{ menuItemId: menu.id, quantity: 1 }], ...extra
    }, as);
    const quote = (id: number, as = auth) => request(app).get(`/api/orders/${id}/staff-payment-quote`).set('Authorization', as);
    const pay = (id: number, body: object) => staffPost(`/api/orders/${id}/pay`, body);
    return { admin, cashier, kitchen, auth, cash, bank, customer, other, reservation, table, otherTable, menu, create, quote, pay };
  }

  it('only links an explicit checked-in visit and rejects the wrong table, customer, and stale visit', async () => {
    const f = await fixture();
    const plain = (await f.create().expect(201)).body.data.order;
    expect(plain.reservationId).toBeNull();
    await f.create({ reservationId: f.reservation.id, tableId: f.otherTable.id }).expect(409);
    await f.create({ reservationId: f.reservation.id, customerId: f.other.id }).expect(409);
    const input = { reservationId: f.reservation.id, customerId: f.customer.id, idempotencyKey: 'booking-01' };
    const bound = (await f.create(input).expect(201)).body.data.order;
    expect(bound).toMatchObject({ reservationId: f.reservation.id, customerId: f.customer.id, tableId: f.table.id, paymentStatus: 'UNPAID' });
    for (const action of ['payment-quote', 'payment-declaration']) {
      await request(app).post(`/api/orders/${bound.id}/${action}`).send({ reservationAccessToken: f.reservation.accessToken }).expect(404);
    }
    const guestTable = (await request(app).get(`/api/tables/qr/${f.table.qrCodeToken}`)
      .set('X-Reservation-Token', f.reservation.accessToken).expect(200)).body.data.table;
    expect(guestTable.orders).toEqual([]);
    const qrQueue = (await request(app).get('/api/orders/payment-confirmations').set('Authorization', f.auth).expect(200)).body.data;
    expect(qrQueue).toEqual([]);
    await f.create({ ...input, reservationId: undefined }).expect(409);
    await prismaTest.reservation.update({ where: { id: f.reservation.id }, data: { status: 'COMPLETED' } });
    await f.create(input).expect(200);
    await f.create({ ...input, idempotencyKey: 'booking-new' }).expect(409);
    await f.create(input, bearer(f.kitchen)).expect(403);
    const guest = { orderType: 'DINE_IN', tableId: f.table.id, qrCodeToken: f.table.qrCodeToken,
      reservationAccessToken: f.reservation.accessToken, reservationId: f.reservation.id, items: [{ menuItemId: f.menu.id, quantity: 1 }] };
    await request(app).post('/api/orders').send(guest).expect(403);
  });

  it('quotes only, handles a fully credited bill, rejects a stale concurrent quote, and records only additional cash', async () => {
    const f = await fixture();
    const create = async () => (await f.create({ reservationId: f.reservation.id }).expect(201)).body.data.order;
    const a = await create(), b = await create();
    const drawer = (await request(app).post('/api/cashbook/drawer-shifts').set('Authorization', f.auth)
      .send({ accountId: f.cash.id, openingFloat: 10000, requestId: 'pos-booking-shift' }).expect(201)).body.data;
    const kitchen = () => request(app).get('/api/orders?status=PENDING').set('Authorization', bearer(f.kitchen)).expect(200);
    expect((await kitchen()).body.data).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: a.id })]));
    const q1 = (await f.quote(a.id).expect(200)).body.data;
    const q2 = (await f.quote(b.id).expect(200)).body.data;
    expect(q1).toMatchObject({ orderId: a.id, reservationId: f.reservation.id, availableDeposit: 200000, appliedDeposit: a.finalAmount, amountDue: 0 });
    expect(await prismaTest.reservationDepositTransaction.count()).toBe(1);
    expect(await prismaTest.cashVoucher.count()).toBe(1);
    await f.quote(b.id, bearer(f.kitchen)).expect(403);
    await request(app).get(`/api/orders/${b.id}/staff-payment-quote`).expect(401);
    await f.pay(a.id, { paymentMethod: 'CASH' }).expect(409);
    await f.pay(a.id, { expectedQuote: q2 }).expect(409);
    expect(await prismaTest.orderPaymentTransaction.count()).toBe(0);
    const submissions = await Promise.all([f.pay(a.id, { expectedQuote: q1 }), f.pay(b.id, { expectedQuote: q2 })]);
    expect(submissions.map(s => s.status).sort()).toEqual([200, 409]);
    const loser = submissions[0].status === 409 ? a : b;
    const winner = loser.id === a.id ? b : a;
    expect(await prismaTest.orderPaymentTransaction.count()).toBe(0);
    expect(await prismaTest.order.findUniqueOrThrow({ where: { id: winner.id } })).toMatchObject({ status: 'PENDING', paymentStatus: 'PAID', paymentMethod: null });
    expect(await prismaTest.auditLog.count({ where: { targetType: 'Order', targetId: winner.id, action: 'RESERVATION_DEPOSIT_APPLIED_TO_ORDER' } })).toBe(1);
    expect((await kitchen()).body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: winner.id })]));
    expect((await kitchen()).body.data).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: loser.id })]));
    const current = (await f.quote(loser.id).expect(200)).body.data;
    const used = a.finalAmount;
    expect(current).toMatchObject({ availableDeposit: 200000 - used, appliedDeposit: 200000 - used, amountDue: 2 * used - 200000 });
    await f.pay(loser.id, { expectedQuote: current }).expect(400);
    await f.pay(loser.id, { expectedQuote: current, paymentMethod: 'CASH', financialAccountId: f.cash.id }).expect(200);
    await f.pay(loser.id, { expectedQuote: current, paymentMethod: 'CASH' }).expect(409);
    expect(await prismaTest.cashVoucher.findMany({ select: { sourceType: true, accountId: true, amount: true }, orderBy: { id: 'asc' } })).toEqual([
      { sourceType: 'RESERVATION_DEPOSIT', accountId: f.bank.id, amount: 200000 },
      { sourceType: 'ORDER_PAYMENT', accountId: f.cash.id, amount: 2 * used - 200000 }
    ]);
    const d = (await request(app).get(`/api/cashbook/drawer-shifts/${drawer.id}`).set('Authorization', f.auth).expect(200)).body.data;
    expect(d.shift).toMatchObject({ cashReceipts: 2 * used - 200000, expectedCash: 10000 + 2 * used - 200000 });
    const inv = (await request(app).get(`/api/orders/invoices/${winner.id}`).set('Authorization', f.auth).expect(200)).body.data.invoice;
    expect(inv.reconciliation.totals).toMatchObject({ invoiceAmount: used, depositApplied: used, directReceived: 0, outstanding: 0 });
  });
});
