import { beforeEach, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { prismaTest, truncateAllTables } from '../helpers/database';

const orders = '/api/orders';
const sign = ({ id, username, name, role }: { id: number; username: string; name: string; role: string }) => jwt.sign(
  { sub: String(id), username, name, role }, env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE },
);
describe('Tồn thành phẩm theo chứng từ lúc bán', () => {
  let token: string;
  let kitchen: string;
  let menuId: number;
  const auth = () => ({ Authorization: 'Bearer ' + token });
  const stock = () => prismaTest.menuItem.findUniqueOrThrow({ where: { id: menuId }, select: { stockQuantity: true } }).then(v => v.stockQuantity);
  const setTracking = (trackStock: boolean) => prismaTest.menuItem.update({ where: { id: menuId }, data: { trackStock } });
  const refund = (orderId: number, orderItemId: number, quantity: number, key: string, headers = auth()) =>
    request(app).post(orders + '/returns').set(headers).set('Idempotency-Key', key)
      .send({ orderId, lines: [{ orderItemId, quantity }], refundMethod: 'CASH' });
  async function createOrder(key = 'direct-finished-main'): Promise<{ id: number; itemId: number }> {
    const created = await request(app).post(orders).set(auth()).send({ orderType: 'TAKE_AWAY',
      idempotencyKey: key, items: [{ menuItemId: menuId, quantity: 3 }] });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const order = created.body.data.order ?? created.body.data;
    return { id: order.id, itemId: order.items[0].id };
  }
  async function complete(orderId: number) {
    const paid = await request(app).post(orders + '/' + orderId + '/pay').set(auth()).send({ paymentMethod: 'CASH' });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    for (const status of ['PREPARING', 'READY', 'COMPLETED']) {
      const changed = await request(app).patch(orders + '/' + orderId + '/status').set({ Authorization: 'Bearer ' + kitchen }).send({ status });
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    }
  }
  beforeEach(async () => {
    await truncateAllTables();
    token = sign(await prismaTest.user.create({ data: { username: 'finished-stock-admin', name: 'Quản lý thành phẩm', role: 'ADMIN', passwordHash: 'hash' } }));
    kitchen = sign(await prismaTest.user.create({ data: { username: 'finished-stock-kitchen', name: 'Bếp', role: 'KITCHEN', passwordHash: 'hash' } }));
    const category = await prismaTest.category.create({ data: { name: 'Kiểm tra thành phẩm' } });
    menuId = (await prismaTest.menuItem.create({ data: { categoryId: category.id, sku: 'FIN-STOCK-QA', name: 'Gà giòn thành phẩm',
      basePrice: 50000, trackStock: false, stockQuantity: 10 } })).id;
  });
  it('bán khi tắt theo dõi rồi bật: không được cộng tồn mới khi nhận trả', async () => {
    const order = await createOrder();
    await complete(order.id);
    await setTracking(true);
    expect(await stock()).toBe(10);
    const res = await refund(order.id, order.itemId, 1, 'finished-false-then-true');
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(await stock()).toBe(10);
    expect(res.body.data.lines[0].finishedStockRestoredQuantity).toBe(0);
  });
  it('bán khi đang theo dõi rồi tắt: hoàn từng phần đúng một lần; Bếp không có quyền hoàn', async () => {
    await setTracking(true);
    const order = await createOrder('tracked-finished-order');
    expect(await stock()).toBe(7);
    await complete(order.id);
    await setTracking(false);
    const denied = await refund(order.id, order.itemId, 1, 'finished-kitchen-denied', { Authorization: 'Bearer ' + kitchen });
    expect(denied.status).toBe(403);
    const first = await refund(order.id, order.itemId, 1, 'finished-first-restock');
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(await stock()).toBe(8);
    expect(first.body.data.lines[0].finishedStockRestoredQuantity).toBe(1);
    const replay = await refund(order.id, order.itemId, 1, 'finished-first-restock');
    expect([200, 201]).toContain(replay.status);
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect(await stock()).toBe(8);
    await setTracking(true);
    const next = await refund(order.id, order.itemId, 2, 'finished-second-restock');
    expect(next.status, JSON.stringify(next.body)).toBe(201);
    expect(await stock()).toBe(10);
    expect(next.body.data.lines[0].finishedStockRestoredQuantity).toBe(2);
    const trace = await request(app).get('/api/inventory/orders/' + order.id + '/kitchen-trace').set(auth());
    expect(trace.status, JSON.stringify(trace.body)).toBe(200);
    expect(trace.body.data.finishedStock.items[0].finishedStockHeldQuantity).toBe(3);
    expect(trace.body.data.finishedStock.returns.flatMap((r: { lines: Array<{ finishedStockRestoredQuantity: number }> }) =>
      r.lines.map(l => l.finishedStockRestoredQuantity))).toEqual([1, 2]);
  });
  it('hủy sau khi tắt theo dõi, và không hoàn trùng khi gọi lại', async () => {
    await setTracking(true);
    const order = await createOrder('void-finished-stock-order');
    expect(await stock()).toBe(7);
    await setTracking(false);
    const cancel = () => request(app).patch(orders + '/' + order.id + '/void').set(auth()).send({ reason: 'Khách hủy trước phục vụ' });
    const res = await cancel();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await stock()).toBe(10);
    await cancel();
    expect(await stock()).toBe(10);
    expect(await prismaTest.orderItemCancellation.findFirstOrThrow({ where: { orderId: order.id },
      select: { finishedStockRestoredQuantity: true } })).toEqual({ finishedStockRestoredQuantity: 3 });
  });
  it('quét hết hạn: chỉ hoàn tồn đã ghi giữ, không hoàn lần hai', async () => {
    await setTracking(true);
    const order = await createOrder('expire-finished-stock-order');
    const old = new Date(Date.now() - 72 * 3600 * 1000);
    await prismaTest.order.update({ where: { id: order.id }, data: { createdAt: old, updatedAt: old } });
    await setTracking(false);
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await request(app).post(orders + '/auto-cancel-expired?timeoutMinutes=60').set(auth());
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await stock()).toBe(10);
    }
    expect(await prismaTest.orderItemCancellation.count({ where: { orderId: order.id, finishedStockRestoredQuantity: 3 } })).toBe(1);
  });
  it('hoàn tiền lịch sử không có snapshot, không suy đoán thành phẩm từ trackStock hiện tại', async () => {
    const order = await createOrder('legacy-finished-stock-order');
    await complete(order.id);
    await prismaTest.orderItem.update({ where: { id: order.itemId }, data: { finishedStockHeldQuantity: null, finishedStockHeldAt: null } });
    await setTracking(true);
    const res = await refund(order.id, order.itemId, 1, 'legacy-finished-stock-refund');
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(await stock()).toBe(10);
    expect(res.body.data.lines[0].finishedStockRestoredQuantity).toBeNull();
  });
});
