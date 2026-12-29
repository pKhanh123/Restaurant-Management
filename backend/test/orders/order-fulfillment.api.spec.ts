import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { bearer } from '../helpers/cash-trace-fixture';
import { prismaTest as db, truncateAllTables } from '../helpers/database';

describe('Editing fulfillment on a saved POS order', () => {
  beforeEach(truncateAllTables);
  afterAll(() => db.$disconnect());

  async function fixture() {
    const staff = await db.user.create({ data: { username: 'edit-pos', name: 'Thu ngân thử', role: 'CASHIER', passwordHash: 'fixture' } });
    const kitchen = await db.user.create({ data: { username: 'edit-kds', name: 'Bếp thử', role: 'KITCHEN', passwordHash: 'fixture' } });
    const auth = bearer(staff);
    const category = await db.category.create({ data: { name: 'Món thử chuyển đơn' } });
    const ingredient = await db.ingredient.create({ data: { sku: 'EDIT-RAW', name: 'Nguyên liệu mẫu', unit: 'g', currentStock: 50 } });
    const dish = await db.menuItem.create({ data: {
      categoryId: category.id, sku: 'EDIT-SKU', name: 'Món mẫu', basePrice: 20000, trackStock: true, stockQuantity: 12,
      menuItemIngredients: { create: { ingredientId: ingredient.id, quantityRequired: 2 } }
    } });
    const partner = await db.deliveryPartner.create({ data: { code: 'EDIT-PARTNER', name: 'Đối tác mẫu' } });
    const customer = await db.customer.create({ data: { code: 'EDIT-CUSTOMER', name: 'Khách thử' } });
    const [source, target, alternate] = await Promise.all([91, 92, 93].map(tableNumber => db.diningTable.create({
      data: { tableNumber, qrCodeToken: randomUUID() }
    })));
    const create = (options: object = {}) => request(app).post('/api/orders').set('Authorization', auth).send({
      orderType: 'DINE_IN', tableId: source.id, customerId: customer.id, items: [{ menuItemId: dish.id, quantity: 1 }], ...options
    }).expect(201).then(result => result.body.data.order);
    const invoice = (id: number) => request(app).get(`/api/orders/invoices/${id}`).set('Authorization', auth).expect(200).then(r => r.body.data.invoice);
    const edit = (order: { id: number; updatedAt: string }, payload: object, actor = auth) => request(app)
      .patch(`/api/orders/${order.id}/fulfillment`).set('Authorization', actor).send({ expectedUpdatedAt: order.updatedAt, ...payload });
    const kds = () => request(app).get('/api/orders?status=PENDING,PREPARING,READY').set('Authorization', bearer(kitchen)).expect(200).then(r => r.body.data);
    return { staff, kitchen, auth, ingredient, dish, customer, partner, source, target, alternate, create, invoice, edit, kds };
  }

  it('moves only the selected order, updates both table pointers and rejects simultaneous stale updates', async () => {
    const f = await fixture();
    const first = await f.create();
    const second = await f.create();
    const edits = await Promise.all([f.target, f.alternate].map(table => f.edit(first, { orderType: 'DINE_IN', tableId: table.id })));
    expect(edits.map(result => result.status).sort()).toEqual([200, 409]);
    const destination = edits[0].status === 200 ? f.target : f.alternate;
    expect(await db.order.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ tableId: destination.id, finalAmount: first.finalAmount });
    expect(await db.diningTable.findUniqueOrThrow({ where: { id: f.source.id } })).toMatchObject({ status: 'OCCUPIED', currentOrderId: second.id });
    expect(await db.diningTable.findUniqueOrThrow({ where: { id: destination.id } })).toMatchObject({ status: 'OCCUPIED', currentOrderId: first.id });
    const log = await db.auditLog.findMany({ where: { action: 'ORDER_FULFILLMENT_CHANGED', targetId: first.id } });
    expect(log).toEqual([expect.objectContaining({ actorId: f.staff.id, metadata: expect.objectContaining({
      before: expect.objectContaining({ tableId: f.source.id }), after: expect.objectContaining({ tableId: destination.id })
    }) })]);
  });

  it('updates delivery fees and kitchen visibility without rewriting prices, voucher, customer, stock or ledger', async () => {
    const f = await fixture();
    const voucher = await db.voucher.create({ data: {
      code: 'EDIT-PROMO', title: 'Ưu đãi mẫu', discountType: 'FIXED_AMOUNT', discountValue: 1000, usageLimit: 3,
      startDate: new Date(Date.now() - 60000), endDate: new Date(Date.now() + 600000)
    } });
    const original = await f.create({ voucherCode: voucher.code });
    const originalInvoice = await f.invoice(original.id);
    const orderItems = await db.orderItem.findMany({ where: { orderId: original.id } });
    const heldStock = (await db.menuItem.findUniqueOrThrow({ where: { id: f.dish.id } })).stockQuantity;
    expect((await f.kds()).some((entry: { id: number }) => entry.id === original.id)).toBe(false);

    await f.edit(original, { orderType: 'DELIVERY', deliveryPartnerId: f.partner.id, deliveryAddress: 'Địa chỉ mẫu 12', deliveryFee: 6000 }).expect(200);
    const converted = await db.order.findUniqueOrThrow({ where: { id: original.id } });
    expect(converted).toMatchObject({
      code: original.code, orderType: 'DELIVERY', tableId: null, customerId: f.customer.id, deliveryPartnerId: f.partner.id,
      deliveryFee: 6000, finalAmount: original.finalAmount + 6000, vatAmount: original.vatAmount, discountAmount: original.discountAmount
    });
    const deliveryInvoice = await f.invoice(original.id);
    expect(deliveryInvoice).toMatchObject({ deliveryAddress: 'Địa chỉ mẫu 12', pricingSnapshot: originalInvoice.pricingSnapshot });
    expect(await db.diningTable.findUniqueOrThrow({ where: { id: f.source.id } })).toMatchObject({ status: 'AVAILABLE', currentOrderId: null });
    expect(await f.kds()).toContainEqual(expect.objectContaining({ id: original.id, orderType: 'DELIVERY' }));
    const deliveryList = await request(app).get('/api/orders/invoices?orderTypes=DELIVERY').set('Authorization', f.auth).expect(200);
    expect(deliveryList.body.data.items).toContainEqual(expect.objectContaining({ id: original.id }));

    await request(app).post(`/api/orders/${original.id}/pay`).set('Authorization', f.auth)
      .send({ paymentMethod: 'CASH', expectedInvoiceTotal: original.finalAmount }).expect(409);
    await f.edit({ ...original, updatedAt: converted.updatedAt.toISOString() }, { orderType: 'TAKE_AWAY' }).expect(200);
    expect(await db.order.findUniqueOrThrow({ where: { id: original.id } })).toMatchObject({
      orderType: 'TAKE_AWAY', deliveryAddress: null, deliveryPartnerId: null, deliveryFee: 0, finalAmount: original.finalAmount
    });
    expect((await f.kds()).some((entry: { id: number }) => entry.id === original.id)).toBe(false);
    expect(await db.orderItem.findMany({ where: { orderId: original.id } })).toEqual(orderItems);
    expect((await db.voucher.findUniqueOrThrow({ where: { id: voucher.id } })).usedCount).toBe(1);
    expect((await db.ingredient.findUniqueOrThrow({ where: { id: f.ingredient.id } })).currentStock).toBe(50);
    expect((await db.menuItem.findUniqueOrThrow({ where: { id: f.dish.id } })).stockQuantity).toBe(heldStock);
    expect(await db.inventoryTransaction.count({ where: { orderId: original.id } })).toBe(0);
    expect(await db.orderPaymentTransaction.count({ where: { orderId: original.id } })).toBe(0);
  });

  it('blocks invalid roles, unavailable tables, old coordinates and changes after kitchen or payment advances', async () => {
    const f = await fixture();
    const original = await f.create();
    const move = { orderType: 'DINE_IN', tableId: f.target.id };
    await request(app).patch(`/api/orders/${original.id}/fulfillment`).send(move).expect(401);
    await f.edit(original, move, bearer(f.kitchen)).expect(403);
    await db.diningTable.update({ where: { id: f.target.id }, data: { status: 'DIRTY' } });
    await f.edit(original, move).expect(409);
    await f.edit(original, { orderType: 'DELIVERY', deliveryAddress: 'Thiếu đối tác', deliveryFee: 0 }).expect(400);
    await f.edit({ ...original, updatedAt: new Date(0).toISOString() }, { orderType: 'TAKE_AWAY' }).expect(409);
    await request(app).post(`/api/orders/${original.id}/pay`).set('Authorization', f.auth).send({ paymentMethod: 'CASH' }).expect(200);
    const paid = await f.invoice(original.id);
    expect(paid.fulfillmentEdit).toMatchObject({ canMoveTable: true, canChangeType: false });
    await f.edit({ id: original.id, updatedAt: paid.fulfillmentEdit.updatedAt }, { orderType: 'TAKE_AWAY' }).expect(409);
    await f.edit({ id: original.id, updatedAt: paid.fulfillmentEdit.updatedAt }, { orderType: 'DINE_IN', tableId: f.alternate.id }).expect(200);

    const delivery = await f.create({ tableId: undefined, orderType: 'DELIVERY', deliveryPartnerId: f.partner.id, deliveryAddress: 'Địa chỉ mẫu 13' });
    await request(app).patch(`/api/orders/${delivery.id}/status`).set('Authorization', bearer(f.kitchen)).send({ status: 'PREPARING' }).expect(200);
    const preparing = await db.order.findUniqueOrThrow({ where: { id: delivery.id } });
    await f.edit({ id: delivery.id, updatedAt: preparing.updatedAt.toISOString() }, { orderType: 'TAKE_AWAY' }).expect(409);
    expect((await f.invoice(delivery.id)).fulfillmentEdit).toBeNull();
  });

  it('keeps a source table occupied when another order is awaiting payment confirmation', async () => {
    const f = await fixture();
    const moving = await f.create();
    const waiting = await f.create();
    await db.order.update({ where: { id: waiting.id }, data: { paymentStatus: 'WAITING_CONFIRMATION' } });
    await f.edit(moving, { orderType: 'TAKE_AWAY' }).expect(200);
    expect(await db.diningTable.findUniqueOrThrow({ where: { id: f.source.id } })).toMatchObject({ status: 'OCCUPIED', currentOrderId: null });
    expect(await db.order.findUniqueOrThrow({ where: { id: waiting.id } })).toMatchObject({ tableId: f.source.id, paymentStatus: 'WAITING_CONFIRMATION' });
  });
});
