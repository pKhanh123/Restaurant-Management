import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { OrdersService } from '../../src/modules/orders/orders.service';
import { prismaTest, validateTestEnvironment, truncateAllTables, seededUserIds } from '../helpers/database';
import { seedDatabase } from '../../prisma/seed';

describe('POS partial item cancellation', () => {
  let actors: Awaited<ReturnType<typeof seededUserIds>>;
  let menuItemId: number;
  let trackedId: number;
  const authorization = (role: 'admin' | 'cashier' | 'kitchen') => `Bearer ${jwt.sign(
    { sub: String(actors[role]), username: role, name: role, role: role.toUpperCase() }, env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
  )}`;
  beforeAll(async () => {
    validateTestEnvironment();
    await truncateAllTables();
    await seedDatabase(prismaTest);
    actors = await seededUserIds();
    const category = await prismaTest.category.create({ data: { name: 'Partial cancel test' } });
    const base = { categoryId: category.id, basePrice: 12001, stockQuantity: 30 };
    const [plain, tracked] = await Promise.all([
      prismaTest.menuItem.create({ data: { ...base, sku: 'PARTIAL-PLAIN', name: 'Untracked test dish', trackStock: false } }),
      prismaTest.menuItem.create({ data: { ...base, sku: 'PARTIAL-TRACKED', name: 'Tracked test dish', trackStock: true } }),
    ]);
    menuItemId = plain.id;
    trackedId = tracked.id;
  }, 120000);
  afterAll(async () => prismaTest.$disconnect());

  async function makeOrder(id = menuItemId, quantity = 3) {
    const { order } = await OrdersService.createOrder({
      orderType: 'TAKE_AWAY', idempotencyKey: randomUUID(), items: [{ menuItemId: id, quantity, selectedModifiers: [] }],
    }, actors.cashier);
    return { id: order.id, itemId: order.items[0].id };
  }
  const body = () => ({ quantity: 1, reason: 'Khách giảm một phần', requestId: randomUUID() });
  const cancel = (order: { id: number; itemId: number }, payload = body(), role: 'admin' | 'cashier' | 'kitchen' = 'cashier') =>
    request(app).post(`/api/orders/${order.id}/items/${order.itemId}/cancel`).set('Authorization', authorization(role)).send(payload);

  it('updates pricing + remaining quantity atomically and deduplicates simultaneous requests', async () => {
    const order = await makeOrder();
    const payload = body();
    const [first, replay] = await Promise.all([cancel(order, payload), cancel(order, payload)]);
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    const returned = first.body.data;
    expect(returned).toMatchObject({ totalAmount: 24002, vatAmount: 1920, finalAmount: 25922,
      items: [expect.objectContaining({ id: order.itemId, quantity: 2, subtotal: 24002 })] });
    expect(await prismaTest.orderItemCancellation.findMany({ where: { orderId: order.id } })).toEqual([
      expect.objectContaining({ quantity: 1, lineAmount: 12001, source: 'ITEM_CANCEL', preparationStateSnapshot: 'NOT_STARTED',
        sourceKey: `ITEM_CANCEL_V1:${order.id}:${order.itemId}:${payload.requestId}`, reason: payload.reason,
        inventoryEffect: 'NONE', cancelledByUserId: actors.cashier }),
    ]);
    expect((await cancel(order, { ...payload, reason: 'Lý do khác' })).status).toBe(409);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: menuItemId } })).stockQuantity).toBe(30);
    expect(await prismaTest.inventoryTransaction.count({ where: { orderId: order.id } })).toBe(0);
  });

  it('rejects kitchen access, empty reason, full removal, and reserved stock without an audit write', async () => {
    const plain = await makeOrder();
    expect((await cancel(plain, body(), 'kitchen')).status).toBe(403);
    expect((await cancel(plain, { ...body(), reason: ' ' })).status).toBe(400);
    expect((await cancel(plain, { ...body(), quantity: 3 })).status).toBe(400);
    const tracked = await makeOrder(trackedId);
    expect((await cancel(tracked)).status).toBe(409);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: trackedId } })).stockQuantity).toBe(27);
    expect(await prismaTest.orderItemCancellation.count({ where: { orderId: { in: [plain.id, tracked.id] } } })).toBe(0);
  });

  it('serializes different retries and rejects once the kitchen has started', async () => {
    const order = await makeOrder(menuItemId, 2);
    const results = await Promise.all([cancel(order), cancel(order, body(), 'admin')]);
    expect(results.map(result => result.status).sort()).toEqual([200, 400]);
    await OrdersService.authorizeReservationOrderPayLater(order.id, { reason: 'Fixture approved pay after service' }, actors.admin, 'Fixture Admin');
    await OrdersService.updateOrderStatus(order.id, 'PREPARING', actors.kitchen);
    expect((await cancel(order)).status).toBe(409);
    expect((await prismaTest.orderItem.findUniqueOrThrow({ where: { id: order.itemId } })).quantity).toBe(1);
  });

  it('rejects paid or discounted orders before mutating a line', async () => {
    const paid = await makeOrder();
    await prismaTest.order.update({ where: { id: paid.id }, data: { paymentStatus: 'PAID', paidAt: new Date() } });
    expect((await cancel(paid)).status).toBe(409);
    const discounted = await makeOrder();
    await prismaTest.order.update({ where: { id: discounted.id }, data: { discountAmount: 1000 } });
    expect((await cancel(discounted)).status).toBe(409);
    expect(await prismaTest.orderItemCancellation.count({ where: { orderId: { in: [paid.id, discounted.id] } } })).toBe(0);
  });

  it('C04: serializes payment and partial cancellation without invoice drift', async () => {
    for (let run = 0; run < 3; run++) {
      const order = await makeOrder();
      const payment = () => request(app).post(`/api/orders/${order.id}/pay`)
        .set('Authorization', authorization('cashier')).send({ paymentMethod: 'CASH' });
      const [paid, cancelled] = run % 2 === 0
        ? await Promise.all([payment(), cancel(order)])
        : await Promise.all([cancel(order), payment()]).then(([c, p]) => [p, c] as const);
      expect(paid.status, JSON.stringify(paid.body)).toBe(200);
      expect([200, 409]).toContain(cancelled.status);
      const saved = await prismaTest.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
      const applied = cancelled.status === 200;
      expect(saved).toMatchObject({ status: 'PENDING', paymentStatus: 'PAID', completedAt: null });
      expect(saved.items[0].quantity).toBe(applied ? 2 : 3);
      expect(Number(saved.totalAmount)).toBe(applied ? 24002 : 36003);
      expect(Number(paid.body.data.order.finalAmount)).toBe(Number(saved.finalAmount));
      expect(await prismaTest.orderItemCancellation.count({ where: { orderId: order.id } })).toBe(applied ? 1 : 0);
      expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: order.id } })).toBe(1);
      expect((await payment()).status).toBe(409);
    }
  });

});
