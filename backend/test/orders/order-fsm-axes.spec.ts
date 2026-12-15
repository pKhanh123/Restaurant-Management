import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { seedDatabase } from '../../prisma/seed';
import { prismaTest, seededUserIds, truncateAllTables, validateTestEnvironment } from '../helpers/database';

describe('Independent settlement and fulfillment', () => {
  let actors: Awaited<ReturnType<typeof seededUserIds>>;
  let dish: number;
  let tableIds: number[];
  const jwtFor = (name: keyof typeof actors) => `Bearer ${jwt.sign({
    sub: String(actors[name]), username: name, name, role: name.toUpperCase(),
  }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE })}`;
  const pos = (tableId: number) => request(app).post('/api/orders').set('Authorization', jwtFor('cashier'))
    .send({ idempotencyKey: randomUUID(), orderType: 'DINE_IN', tableId, items: [{ menuItemId: dish, quantity: 1 }] });
  const pay = (id: number) => request(app).post(`/api/orders/${id}/pay`)
    .set('Authorization', jwtFor('cashier')).send({ paymentMethod: 'CASH' });
  const kitchen = (id: number, status: string) => request(app).patch(`/api/orders/${id}/status`)
    .set('Authorization', jwtFor('kitchen')).send({ status });
  async function table(id: number, status: string, currentOrderId: number | null) {
    const response = await request(app).get(`/api/tables/${id}`).set('Authorization', jwtFor('cashier')).expect(200);
    expect(response.body.data.table).toMatchObject({ status, currentOrderId });
    if (currentOrderId) expect(response.body.data.table.orders).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: currentOrderId }),
    ]));
  }

  beforeAll(async () => {
    validateTestEnvironment();
    await truncateAllTables();
    await seedDatabase(prismaTest);
    actors = await seededUserIds();
    const category = await prismaTest.category.create({ data: { name: 'FSM fixtures' } });
    dish = (await prismaTest.menuItem.create({ data: {
      categoryId: category.id, sku: 'FSM-DISH', name: 'FSM test dish', basePrice: 10000, trackStock: false,
    } })).id;
    tableIds = await Promise.all([91, 92, 93, 94].map(async tableNumber => (await prismaTest.diningTable.create({
      data: { tableNumber, qrCodeToken: randomUUID(), status: 'AVAILABLE' },
    })).id));
  }, 120000);
  afterAll(async () => prismaTest.$disconnect());

  it('pay first: paid order remains PENDING on KDS and table closes after service', async () => {
    const id = (await pos(tableIds[0]).expect(201)).body.data.order.id;
    await pay(id).expect(200);
    expect(await prismaTest.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'PENDING', completedAt: null, paymentStatus: 'PAID', paidAt: expect.any(Date),
    });
    await table(tableIds[0], 'OCCUPIED', id);
    await request(app).patch(`/api/tables/${tableIds[0]}/status`).set('Authorization', jwtFor('cashier'))
      .send({ status: 'DIRTY' }).expect(409);
    await kitchen(id, 'PREPARING').expect(200);
    await kitchen(id, 'READY').expect(200);
    await kitchen(id, 'COMPLETED').expect(200);
    await table(tableIds[0], 'AVAILABLE', null);
  });

  it('serve first: table remains active until payment and completedAt is immutable', async () => {
    const id = (await pos(tableIds[1]).expect(201)).body.data.order.id;
    await kitchen(id, 'PREPARING').expect(200);
    await kitchen(id, 'READY').expect(200);
    await kitchen(id, 'COMPLETED').expect(200);
    const completed = await prismaTest.order.findUniqueOrThrow({ where: { id } });
    await table(tableIds[1], 'OCCUPIED', id);
    await pay(id).expect(200);
    expect(await prismaTest.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'COMPLETED', completedAt: completed.completedAt, paymentStatus: 'PAID',
    });
    await table(tableIds[1], 'AVAILABLE', null);
  });

  it('preserves READY on payment and does not settle terminal/counter-unsupported states', async () => {
    const id = (await pos(tableIds[2]).expect(201)).body.data.order.id;
    await kitchen(id, 'PREPARING').expect(200);
    await kitchen(id, 'READY').expect(200);
    await pay(id).expect(200);
    const ready = await prismaTest.order.findUniqueOrThrow({ where: { id } });
    expect(ready).toMatchObject({ status: 'READY', completedAt: null, paymentStatus: 'PAID' });
    await table(tableIds[2], 'OCCUPIED', id);
    const other = (await pos(tableIds[3]).expect(201)).body.data.order.id;
    await prismaTest.order.update({ where: { id: other }, data: { paymentStatus: 'WAITING_CONFIRMATION' } });
    await pay(other).expect(409);
    await prismaTest.order.update({ where: { id: other }, data: { status: 'CANCELLED', paymentStatus: 'VOIDED' } });
    await pay(other).expect(409);
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: other } })).toBe(0);
  });

  it('preserves an aged payment declaration for staff reconciliation instead of auto-voiding it', async () => {
    const created = await request(app).post('/api/orders').set('Authorization', jwtFor('cashier'))
      .send({ orderType: 'TAKE_AWAY', items: [{ menuItemId: dish, quantity: 1 }] }).expect(201);
    const id = created.body.data.order.id;
    await prismaTest.order.update({ where: { id }, data: {
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000), paymentStatus: 'WAITING_CONFIRMATION',
    } });
    await request(app).post('/api/orders/auto-cancel-expired').set('Authorization', jwtFor('admin')).expect(200);
    await request(app).patch(`/api/orders/${id}/void`).set('Authorization', jwtFor('admin'))
      .send({ reason: 'Chưa đối soát xong' }).expect(409);
    expect(await prismaTest.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'PENDING', paymentStatus: 'WAITING_CONFIRMATION', cancelledAt: null,
    });
  });

  it('keeps POS create gated to Admin/Cashier and staff-only kitchen transitions', async () => {
    const payload = { orderType: 'TAKE_AWAY', items: [{ menuItemId: dish, quantity: 1 }] };
    await request(app).post('/api/orders').set('Authorization', jwtFor('kitchen')).send(payload).expect(403);
    await request(app).post('/api/orders').send(payload).expect(403);
    const created = await request(app).post('/api/orders').set('Authorization', jwtFor('admin')).send(payload).expect(201);
    const id = created.body.data.order.id;
    await request(app).patch(`/api/orders/${id}/status`).set('Authorization', jwtFor('cashier'))
      .send({ status: 'PREPARING' }).expect(403);
    await request(app).patch(`/api/orders/${id}/status`).set('Authorization', jwtFor('admin'))
      .send({ status: 'PREPARING' }).expect(200);
  });

  it('C05: separates invoice, served goods and cash receipts across Vietnamese midnight', async () => {
    const created = await pos(tableIds[0]).expect(201);
    const { id, code } = created.body.data.order;
    await pay(id).expect(200);
    for (const status of ['PREPARING', 'READY', 'COMPLETED']) await kitchen(id, status).expect(200);
    const beforeMidnight = new Date('2026-10-03T16:59:59.000Z');
    const midnight = new Date('2026-10-03T17:00:00.000Z');
    await prismaTest.order.update({ where: { id }, data: {
      createdAt: new Date('2026-10-03T16:30:00.000Z'), paidAt: beforeMidnight,
      preparingAt: beforeMidnight, readyAt: midnight, completedAt: midnight,
    } });
    expect((await prismaTest.orderPaymentTransaction.updateMany({
      where: { orderId: id, status: 'SUCCESS' }, data: { confirmedAt: beforeMidnight },
    })).count).toBe(1);
    const report = async (date: string, concern: string) => {
      const result = await request(app).get('/api/reports/end-of-day').set('Authorization', jwtFor('admin'))
        .query({ date, concern, search: code }).expect(200);
      return result.body.data.rows;
    };
    expect(await report('2026-10-03', 'SALES')).toEqual([expect.objectContaining({ orderId: id, recordType: 'INVOICE' })]);
    expect(await report('2026-10-04', 'SALES')).toEqual([]);
    expect(await report('2026-10-03', 'GOODS')).toEqual([]);
    expect(await report('2026-10-04', 'GOODS')).toEqual([expect.objectContaining({ orderId: id, quantity: 1 })]);
    expect(await report('2026-10-03', 'CASHFLOW')).toEqual([expect.objectContaining({ documentCode: code, sourceType: 'ORDER_PAYMENT' })]);
    expect(await report('2026-10-04', 'CASHFLOW')).toEqual([]);
  });

});
