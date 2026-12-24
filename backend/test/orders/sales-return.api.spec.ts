import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { prismaTest, truncateAllTables } from '../helpers/database';

describe('Sales returns API', () => {
  let token: string;
  let kitchenToken: string;
  let orderId: number;
  let orderItemId: number;
  let ingredientId: number;
  let menuItemId: number;
  let tableId: number;
  const root = '/api/orders/returns';

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const postReturn = (body: Record<string, unknown>, idempotencyKey: string) => request(app).post(root).set(auth()).set('Idempotency-Key', idempotencyKey).send(body);
  const sign = (user: { id: number; username: string; name: string; role: 'ADMIN' | 'KITCHEN' | 'CASHIER' }) => jwt.sign(
    { sub: String(user.id), username: user.username, name: user.name, role: user.role },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
  );

  beforeEach(async () => {
    await truncateAllTables();
    const admin = await prismaTest.user.create({ data: { username: `return-admin-${Date.now()}`, passwordHash: 'hash', name: 'Quản lý trả hàng', role: 'ADMIN' } });
    const kitchen = await prismaTest.user.create({ data: { username: `return-kitchen-${Date.now()}`, passwordHash: 'hash', name: 'Bếp', role: 'KITCHEN' } });
    token = sign(admin); kitchenToken = sign(kitchen);
    const category = await prismaTest.category.create({ data: { name: 'Món trả hàng' } });
    const menu = await prismaTest.menuItem.create({ data: { categoryId: category.id, sku: 'RETURN-001', name: 'Gà rán trả hàng', basePrice: 50000, trackStock: true, stockQuantity: 3 } });
    menuItemId = menu.id;
    const ingredient = await prismaTest.ingredient.create({ data: { sku: 'RETURN-ING', name: 'Gà nguyên liệu', unit: 'phần', currentStock: 8, costPerUnit: 20000 } });
    ingredientId = ingredient.id;
    await prismaTest.menuItemIngredient.create({ data: { menuItemId: menu.id, ingredientId: ingredient.id, quantityRequired: 1 } });
    const table = await prismaTest.diningTable.create({ data: { tableNumber: 41, qrCodeToken: `return-qr-${Date.now()}` } });
    tableId = table.id;
    const order = await prismaTest.order.create({
      data: {
        code: `HD-RETURN-${Date.now()}`, orderType: 'DINE_IN', status: 'COMPLETED', paymentStatus: 'PAID', paymentMethod: 'CASH',
        tableId: table.id, totalAmount: 100000, vatAmount: 8000, finalAmount: 108000, paidAt: new Date('2026-09-23T04:00:00Z'),
        items: { create: { menuItemId: menu.id, quantity: 2, unitPrice: 50000, subtotal: 100000,
          finishedStockHeldQuantity: 2, finishedStockHeldAt: new Date('2026-01-01T01:00:00Z') } }
      }, include: { items: true }
    });
    orderId = order.id; orderItemId = order.items[0].id;
    await prismaTest.inventoryTransaction.create({ data: {
      orderId, ingredientId, type: 'AUTO_DEDUCT', quantity: -2, costAmount: 40000
    } });
  });

  it('lists eligible paid orders and creates a partial return atomically', async () => {
    const candidates = await request(app).get(`${root}/candidates?search=HD-RETURN`).set(auth());
    expect(candidates.status).toBe(200);
    expect(candidates.body.data.items[0]).toMatchObject({ orderId, code: expect.stringContaining('HD-RETURN'), tableNumber: 41 });
    expect(candidates.body.data.items[0].remainingItems[0]).toMatchObject({ orderItemId, soldQuantity: 2, returnedQuantity: 0, remainingQuantity: 2, unitPrice: 54000, refundableSubtotal: 108000 });

    const created = await postReturn({ orderId, lines: [{ orderItemId, quantity: 1 }], refundMethod: 'CASH' }, 'partial-return-001');
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ orderId, status: 'COMPLETED', totalRefundDue: 54000, refundedAmount: 54000 });
    expect(created.body.data.returnCode).toMatch(/^THD\d{6,}$/);
    expect((await prismaTest.ingredient.findUniqueOrThrow({ where: { id: ingredientId } })).currentStock).toBe(9);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: menuItemId } })).stockQuantity).toBe(4);
    expect(await prismaTest.inventoryTransaction.count({ where: { orderReturnId: created.body.data.id, type: 'SALES_RETURN' } })).toBe(1);
    expect(await prismaTest.auditLog.count({ where: { action: 'ORDER_RETURN_COMPLETED', targetId: created.body.data.id } })).toBe(1);
  });

  it('restores the original ingredient and cost after the recipe and prices change', async () => {
    const replacement = await prismaTest.ingredient.create({ data: {
      sku: 'RETURN-REPLACEMENT', name: 'Nguyên liệu thay thế', unit: 'phần', currentStock: 10, costPerUnit: 8000
    } });
    await prismaTest.menuItemIngredient.deleteMany({ where: { menuItemId } });
    await prismaTest.menuItemIngredient.create({ data: {
      menuItemId, ingredientId: replacement.id, quantityRequired: 2
    } });
    await prismaTest.ingredient.update({ where: { id: ingredientId }, data: { costPerUnit: 35000 } });

    const response = await postReturn({ orderId, lines: [{ orderItemId, quantity: 1 }] }, 'return-original-ledger');
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      refundedAmount: 54000, inventoryReversal: { status: 'APPLIED' }
    });
    expect(await prismaTest.ingredient.findUniqueOrThrow({ where: { id: ingredientId } }))
      .toMatchObject({ currentStock: 9, costPerUnit: 35000 });
    expect((await prismaTest.ingredient.findUniqueOrThrow({ where: { id: replacement.id } })).currentStock).toBe(10);
    expect(await prismaTest.inventoryTransaction.findMany({
      where: { orderReturnId: response.body.data.id, type: 'SALES_RETURN' }
    })).toMatchObject([{ ingredientId, quantity: 1, costAmount: 20000 }]);
  });

  it('posts the financial refund without guessing raw stock for a multi-line legacy order', async () => {
    await prismaTest.orderItem.create({ data: { orderId, menuItemId, quantity: 1, unitPrice: 50000, subtotal: 50000 } });
    await prismaTest.order.update({ where: { id: orderId }, data: {
      totalAmount: 150000, vatAmount: 12000, finalAmount: 162000
    } });
    const input = { orderId, lines: [{ orderItemId, quantity: 1 }], refundMethod: 'CASH' };
    const response = await postReturn(input, 'return-manual-reconciliation');
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      refundedAmount: 54000, inventoryReversal: { status: 'MANUAL_REVIEW', reason: 'UNATTRIBUTED_ORDER' }
    });
    expect((await prismaTest.ingredient.findUniqueOrThrow({ where: { id: ingredientId } })).currentStock).toBe(8);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: menuItemId } })).stockQuantity).toBe(4);
    expect(await prismaTest.inventoryTransaction.count({ where: { orderReturnId: response.body.data.id } })).toBe(0);
    const audit = await prismaTest.auditLog.findFirstOrThrow({
      where: { targetType: 'OrderReturn', targetId: response.body.data.id, action: 'ORDER_RETURN_COMPLETED' }
    });
    expect(audit.metadata).toMatchObject({ inventoryReversal: response.body.data.inventoryReversal });
    const retry = await postReturn(input, 'return-manual-reconciliation');
    const detail = await request(app).get(root + '/' + response.body.data.id).set(auth());
    expect(retry.body.data.inventoryReversal).toEqual(response.body.data.inventoryReversal);
    expect(detail.body.data.inventoryReversal).toEqual(response.body.data.inventoryReversal);
  });

  it('returns proportional net invoice value, excluding delivery and reconciling rounding', async () => {
    const other = await prismaTest.orderItem.create({ data: { orderId, menuItemId, quantity: 1, unitPrice: 40000, subtotal: 40000 } });
    await prismaTest.orderItem.update({ where: { id: orderItemId }, data: { quantity: 2, unitPrice: 30000, subtotal: 60000 } });
    await prismaTest.order.update({ where: { id: orderId }, data: {
      totalAmount: 100000, discountAmount: 19999, vatAmount: 0, deliveryFee: 10000, finalAmount: 90001,
    } });
    const line = (id: number) => ({ orderId, lines: [{ orderItemId: id, quantity: 1 }], refundMethod: 'CASH' });
    const first = await postReturn(line(orderItemId), 'discount-return-1');
    const second = await postReturn(line(orderItemId), 'discount-return-2');
    const third = await postReturn(line(other.id), 'discount-return-3');
    expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
    expect([first, second, third].map(res => res.body.data.refundedAmount)).toEqual([24000, 24000, 32001]);
    expect(await prismaTest.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({ finalAmount: 90001, discountAmount: 19999 });
  });

  it('rejects inconsistent historical invoice totals without posting a refund', async () => {
    await prismaTest.order.update({ where: { id: orderId }, data: { finalAmount: 99999 } });
    const response = await postReturn({ orderId, lines: [{ orderItemId, quantity: 1 }], refundMethod: 'CASH' }, 'legacy-review');
    expect(response.status).toBe(409);
    expect(await prismaTest.orderReturn.count({ where: { orderId } })).toBe(0);
  });

  it('rejects over-return and serializes concurrent attempts', async () => {
    const first = await postReturn({ orderId, lines: [{ orderItemId, quantity: 1 }] }, 'return-first-001');
    expect(first.status).toBe(201);
    const over = await postReturn({ orderId, lines: [{ orderItemId, quantity: 2 }] }, 'return-over-001');
    expect(over.status).toBe(409);
    const concurrent = await Promise.all([
      postReturn({ orderId, lines: [{ orderItemId, quantity: 1 }] }, 'return-concurrent-a'),
      postReturn({ orderId, lines: [{ orderItemId, quantity: 1 }] }, 'return-concurrent-b')
    ]);
    expect(concurrent.map(response => response.status).sort()).toEqual([201, 409]);
  });

  it('replays a partial-return retry without duplicating the refund or inventory movement', async () => {
    const activatedAt = new Date('2026-01-01T00:00:00.000Z');
    await prismaTest.financialAccount.update({ where: { code: 'CASH' }, data: { openingBalance: 100_000, openingAt: activatedAt } });
    await prismaTest.cashbookSetting.update({ where: { id: 1 }, data: { activatedAt } });
    const input = { orderId, lines: [{ orderItemId, quantity: 1 }], refundMethod: 'CASH' };
    // With an active cashbook, PAID alone no longer authorizes a new payout.
    await prismaTest.orderPaymentTransaction.create({data:{orderId,status:'SUCCESS',amount:108000,paymentMethod:'CASH',confirmedAt:new Date('2026-09-23T04:00:00Z')}});
    const [first, retry] = await Promise.all([
      postReturn(input, 'sales-return-same-key-1'),
      postReturn(input, 'sales-return-same-key-1')
    ]);

    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(first.body.data.id).toBe(retry.body.data.id);
    expect(await prismaTest.orderReturn.count({ where: { orderId } })).toBe(1);
    expect(await prismaTest.inventoryTransaction.count({ where: { orderReturnId: first.body.data.id, type: 'SALES_RETURN' } })).toBe(1);
    expect(await prismaTest.cashVoucher.count({ where: { sourceType: 'SALES_RETURN_REFUND', sourceTransactionId: first.body.data.id } })).toBe(1);

    const mismatch = await postReturn({ ...input, note: 'Yêu cầu khác' }, 'sales-return-same-key-1');
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe('SALES_RETURN_IDEMPOTENCY_KEY_REUSED');
  });

  it('lists and loads a completed return and enforces roles', async () => {
    const created = await postReturn({ orderId, lines: [{ orderItemId, quantity: 1 }], note: 'Khách đổi ý' }, 'return-list-001');
    const list = await request(app).get(`${root}?statuses=COMPLETED&tableId=${tableId}`).set(auth());
    expect(list.status).toBe(200);
    expect(list.body.data.items[0]).toMatchObject({ returnCode: created.body.data.returnCode, sourceOrderCode: expect.stringContaining('HD-RETURN'), tableNumber: 41, refundedAmount: 54000 });
    expect(list.body.data.summary).toMatchObject({ totalRefundDue: 54000, totalRefunded: 54000 });
    const detail = await request(app).get(`${root}/${created.body.data.id}`).set(auth());
    expect(detail.status).toBe(200);
    expect(detail.body.data.lines[0]).toMatchObject({ orderItemId, quantity: 1, unitPrice: 54000, lineAmount: 54000 });
    expect((await request(app).get(root)).status).toBe(401);
    expect((await request(app).get(root).set('Authorization', `Bearer ${kitchenToken}`)).status).toBe(403);
  });
  it('shows the exact refund voucher and its own raw stock movement, never an unrelated typed order code', async () => {
    const now = new Date();
    await prismaTest.cashbookSetting.update({where:{id:1},data:{activatedAt: new Date(+now-60000)}});
    await prismaTest.financialAccount.update({where:{code:'CASH'},data:{openingAt:new Date(+now-120000),openingBalance:180000}});
    await prismaTest.orderPaymentTransaction.create({data:{orderId,status:'SUCCESS',amount:108000,paymentMethod:'CASH',confirmedAt:now}});
    const res = await postReturn({orderId,lines:[{orderItemId,quantity:1}],refundMethod:'CASH'}, 'return-source-chain');
    expect(res.status).toBe(201);
    const id = res.body.data.id;
    const voucher = await prismaTest.cashVoucher.findFirstOrThrow({where:{sourceType:'SALES_RETURN_REFUND',sourceTransactionId:id}});
    const movement = await prismaTest.inventoryTransaction.findFirstOrThrow({where:{orderReturnId:id,type:'SALES_RETURN'}});
    const detail = await request(app).get(root+'/'+id).set(auth());
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({orderId,refundedAmount:54000,trace:{voucher:{id:voucher.id,code:voucher.code}, stockMovements:[{id:movement.id,ingredientId,quantity:1}]}});
    const source=await request(app).get('/api/cashbook/vouchers/'+voucher.id+'/source').set(auth());
    expect(source.body.data).toMatchObject({salesReturn:{id,code:res.body.data.returnCode},orders:[{id:orderId}]});
    const cashier=await prismaTest.user.create({data:{username:'return-source-cashier',role:'CASHIER',name:'Thu ngân',passwordHash:'fixture-only'}});
    const cashierDetail=await request(app).get(root+'/'+id).set('Authorization','Bearer '+sign(cashier));
    expect(cashierDetail.body.data.trace.stockMovementCount).toBe(1);
    expect(cashierDetail.body.data.trace).not.toHaveProperty('stockMovements');
    expect((await request(app).get(root+'/'+id).set('Authorization','Bearer '+kitchenToken)).status).toBe(403);
    expect(await prismaTest.cashVoucher.count({where:{sourceType:'SALES_RETURN_REFUND',sourceTransactionId:id}})).toBe(1);
  });

  it('does not refund above successful money evidence even when the invoice flag says PAID; no money or inventory changes', async () => {
    await prismaTest.orderPaymentTransaction.createMany({data:[
      {orderId,amount:54000,status:'SUCCESS',paymentMethod:'CASH'}, {orderId,amount:54000,status:'PENDING',paymentMethod:'BANK_TRANSFER'}
    ]});
    expect((await postReturn({orderId,lines:[{orderItemId,quantity:1}]},'refund-first-portion')).status).toBe(201);
    const candidates=await request(app).get(root+'/candidates').set(auth());
    expect(candidates.body.data.items.find((c:{orderId:number})=>c.orderId===orderId)).toMatchObject({verifiedRefundRemaining:0});
    const reply=await postReturn({orderId,lines:[{orderItemId,quantity:1}]},'refund-second-portion');
    expect(reply.status).toBe(409);
    expect(reply.body.error.code).toBe('SALES_RETURN_EXCEEDS_VERIFIED_CREDIT');
    expect(await prismaTest.orderReturn.count({where:{orderId}})).toBe(1);
    expect((await prismaTest.ingredient.findUniqueOrThrow({where:{id:ingredientId}})).currentStock).toBe(9);
  });

  it('rejects a new payout on an active-cashbook PAID invoice with no recorded receipts, without posting anything',async()=>{
    await prismaTest.cashbookSetting.update({where:{id:1},data:{activatedAt:new Date('2026-01-01T00:00:00Z')}});
    const response=await postReturn({orderId,lines:[{orderItemId,quantity:1}],refundMethod:'CASH'},'refund-missing-money');
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SALES_RETURN_EXCEEDS_VERIFIED_CREDIT');
    expect(await prismaTest.orderReturn.count({where:{orderId}})).toBe(0);
    expect(await prismaTest.cashVoucher.count()).toBe(0);
    expect((await prismaTest.ingredient.findUniqueOrThrow({where:{id:ingredientId}})).currentStock).toBe(8);
  });

});
