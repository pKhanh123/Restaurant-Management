import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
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

  it('pay first: paid order remains PENDING on KDS and table stays occupied until explicitly released', async () => {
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
    await table(tableIds[0], 'OCCUPIED', null);
    const setTable = (actor: keyof typeof actors, status: string) => request(app)
      .patch(`/api/tables/${tableIds[0]}/status`).set('Authorization', jwtFor(actor)).send({ status });
    await setTable('kitchen', 'DIRTY').expect(403);
    await setTable('cashier', 'AVAILABLE').expect(409);
    await setTable('cashier', 'DIRTY').expect(200);
    await table(tableIds[0], 'DIRTY', null);
    await pos(tableIds[0]).expect(409);
    await setTable('cashier', 'AVAILABLE').expect(200);
    await table(tableIds[0], 'AVAILABLE', null);
  });

  const approve = (id: number) => request(app).post(`/api/orders/${id}/pay-later`).set('Authorization', jwtFor('admin'))
    .send({ reason: 'Manager-approved payment after service' });

  it('serve first: table remains active until payment and completedAt is immutable', async () => {
    const id = (await pos(tableIds[1]).expect(201)).body.data.order.id;
    await kitchen(id, 'PREPARING').expect(409);
    await approve(id).expect(200);
    await kitchen(id, 'PREPARING').expect(200);
    await kitchen(id, 'READY').expect(200);
    await kitchen(id, 'COMPLETED').expect(200);
    const completed = await prismaTest.order.findUniqueOrThrow({ where: { id } });
    await table(tableIds[1], 'OCCUPIED', id);
    await pay(id).expect(200);
    expect(await prismaTest.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'COMPLETED', completedAt: completed.completedAt, paymentStatus: 'PAID',
    });
    await table(tableIds[1], 'OCCUPIED', null);
  });

  it('preserves READY on payment and does not settle terminal/counter-unsupported states', async () => {
    const id = (await pos(tableIds[2]).expect(201)).body.data.order.id;
    await approve(id).expect(200);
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


  it('rejects new dine-in orders at a table awaiting cleaning without breaking a legitimate retry', async () => {
    const dining = await prismaTest.diningTable.create({ data: { tableNumber: 95, qrCodeToken: randomUUID() } });
    const creator = () => request(app).post('/api/orders').set('Authorization', jwtFor('cashier'));
    const payload = { idempotencyKey: randomUUID(), orderType: 'DINE_IN', tableId: dining.id, items: [{ menuItemId: dish, quantity: 1 }] };
    const first = await creator().send(payload).expect(201);
    const id = first.body.data.order.id;
    await pay(id).expect(200);
    await kitchen(id, 'PREPARING').expect(200);
    await kitchen(id, 'READY').expect(200);
    await kitchen(id, 'COMPLETED').expect(200);
    await request(app).patch(`/api/tables/${dining.id}/status`).set('Authorization', jwtFor('cashier'))
      .send({ status: 'DIRTY' }).expect(200);
    const replay = await creator().send(payload).expect(200);
    expect(replay.body.data.order.id).toBe(id);
    for (const status of ['DIRTY', 'NEED_CLEANING'] as const) {
      await prismaTest.diningTable.update({ where: { id: dining.id }, data: { status } });
      await creator().send({ ...payload, idempotencyKey: randomUUID() }).expect(409);
    }
    expect(await prismaTest.order.count({ where: { tableId: dining.id } })).toBe(1);
  });

  it('does not mark a table available or dirty while its payment needs reconciliation', async () => {
    const dining = await prismaTest.diningTable.create({ data: { tableNumber: 96, qrCodeToken: randomUUID() } });
    const id = (await pos(dining.id).expect(201)).body.data.order.id;
    await prismaTest.order.update({ where: { id }, data: { paymentStatus: 'WAITING_CONFIRMATION' } });
    for (const status of ['AVAILABLE', 'DIRTY']) {
      await request(app).patch(`/api/tables/${dining.id}/status`).set('Authorization', jwtFor('cashier')).send({ status }).expect(409);
    }
    expect(await prismaTest.diningTable.findUniqueOrThrow({ where: { id: dining.id } })).toMatchObject({ status: 'OCCUPIED', currentOrderId: id });
    expect(await prismaTest.order.findUniqueOrThrow({ where: { id } })).toMatchObject({ paymentStatus: 'WAITING_CONFIRMATION' });
  });


  it('retries a duplicate order code without creating a second order for the request', async () => {
    const creator = () => request(app).post('/api/orders').set('Authorization', jwtFor('cashier'));
    const payload = { idempotencyKey: randomUUID(), orderType: 'TAKE_AWAY', items: [{ menuItemId: dish, quantity: 1 }] };
    const prefix = 'CRISPY-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-';
    const taken = new Set((await prismaTest.order.findMany({ where: { code: { startsWith: prefix } }, select: { code: true } })).map(x => x.code));
    const [first, second] = Array.from({ length: 1000 }, (_, n) => 1000 + n).filter(n => !taken.has(prefix + n));
    const prior = (await creator().send({ ...payload, idempotencyKey: randomUUID() }).expect(201)).body.data.order.id;
    await prismaTest.order.update({ where: { id: prior }, data: { code: prefix + first } });
    const draw = vi.spyOn(Math, 'random').mockReturnValueOnce((first - 999.5) / 9000).mockReturnValueOnce((second - 999.5) / 9000);
    try {
      const made = await creator().send(payload).expect(201);
      expect(made.body.data.order.code).toBe(prefix + second);
      expect(await prismaTest.order.count({ where: { idempotencyKey: payload.idempotencyKey } })).toBe(1);
      expect(await prismaTest.order.findUniqueOrThrow({ where: { id: prior } })).toMatchObject({ code: prefix + first });
    } finally { draw.mockRestore(); }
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
    await pay(id).expect(200);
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
