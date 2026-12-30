import { randomUUID } from 'crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app';
import { OrdersService } from '../../src/modules/orders/orders.service';
import { TablesService } from '../../src/modules/tables/tables.service';
import { SalesReturnService } from '../../src/modules/orders/sales-return.service';
import { ReservationsService } from '../../src/modules/reservations/reservations.service';
import { emitToRoom } from '../../src/lib/socket';
import { bearer } from '../helpers/cash-trace-fixture';
import { prismaTest as db, truncateAllTables } from '../helpers/database';

vi.mock('../../src/lib/socket', () => ({ emitToAll: vi.fn(), emitToRoom: vi.fn() }));

describe('linked table add-on orders', () => {
  beforeEach(async () => { await truncateAllTables(); vi.clearAllMocks(); });
  afterAll(() => db.$disconnect());
  async function fixture() {
    const staff = await db.user.create({ data: { username: 'addon-cashier', name: 'Cashier', role: 'CASHIER', passwordHash: 'fixture' } });
    const kitchen = await db.user.create({ data: { username: 'addon-kitchen', name: 'Kitchen', role: 'KITCHEN', passwordHash: 'fixture' } });
    const admin = await db.user.create({ data: { username: 'addon-admin', name: 'Admin', role: 'ADMIN', passwordHash: 'fixture' } });
    const category = await db.category.create({ data: { name: 'Add-on fixtures' } });
    const ingredient = await db.ingredient.create({ data: { sku: 'ADD-RAW', name: 'Raw', unit: 'g', currentStock: 30 } });
    const dishes = await Promise.all([1, 2].map(index => db.menuItem.create({ data: {
      categoryId: category.id, sku: `ADD-${index}`, name: `Dish ${index}`, basePrice: 10000 * index,
      trackStock: true, stockQuantity: 20, menuItemIngredients: { create: { ingredientId: ingredient.id, quantityRequired: 1 } }
    } })));
    const table = await db.diningTable.create({ data: { tableNumber: 81, qrCodeToken: randomUUID() } });
    const create = () => OrdersService.createOrder({ orderType: 'DINE_IN', tableId: table.id, items: [{ menuItemId: dishes[0].id, quantity: 1, selectedModifiers: [] }] }, staff.id).then(row => row.order);
    const root = await create();
    const pay = (id: number) => OrdersService.payOrder(id, { paymentMethod: 'CASH' }, staff.id, staff.name, 'CASHIER');
    const serve = async (id: number) => { for (const status of ['PREPARING', 'READY', 'COMPLETED'] as const) await OrdersService.updateOrderStatus(id, status, kitchen.id); };
    const payload = { orderType: 'DINE_IN', tableId: table.id, parentOrderId: root.id, tableSessionId: root.tableSessionId,
      items: [{ menuItemId: dishes[1].id, quantity: 1 }], idempotencyKey: 'addon-retry' };
    const addon = (override: object = {}, auth = bearer(staff)) => request(app).post('/api/orders').set('Authorization', auth).send({ ...payload, ...override });
    const view = () => TablesService.getTableById(table.id).then(row => row.table);
    return { staff, admin, kitchen, table, root, dishes, ingredient, create, pay, serve, payload, addon, view };
  }

  it('creates only new lines after prepayment; preserves original and emits only the child', async () => {
    const f = await fixture(); await f.pay(f.root.id);
    const before = await db.order.findUniqueOrThrow({ where: { id: f.root.id }, include: { items: true, paymentTransactions: true } });
    vi.clearAllMocks();
    const response = await f.addon().expect(201); const child = response.body.data.order;
    expect(child).toMatchObject({ parentOrderId: f.root.id, tableSessionId: f.root.tableSessionId, paymentStatus: 'UNPAID', payLaterAuthorized: true, finalAmount: 21600 });
    expect(child.items.map((item: { menuItemId: number }) => item.menuItemId)).toEqual([f.dishes[1].id]);
    expect(await db.order.findUniqueOrThrow({ where: { id: f.root.id }, include: { items: true, paymentTransactions: true } })).toEqual(before);
    const newEvents = vi.mocked(emitToRoom).mock.calls.filter(call => call[1] === 'order:new');
    expect(newEvents).toHaveLength(1); expect(newEvents[0][2]).toMatchObject({ order: { id: child.id } });
    expect((await f.view()).visitSummary).toMatchObject({ settledAmount: 10800, outstandingAmount: 21600 });
    await OrdersService.updateOrderStatus(child.id, 'PREPARING', f.kitchen.id);
    await f.pay(child.id);
    expect(await db.inventoryTransaction.count({ where: { orderId: child.id, type: 'AUTO_DEDUCT' } })).toBe(1);
    expect((await db.ingredient.findUniqueOrThrow({ where: { id: f.ingredient.id } })).currentStock).toBe(28);
    expect((await f.view()).visitSummary).toMatchObject({ settledAmount: 32400, outstandingAmount: 0 });
  });

  it('can add after the old receipt is served and paid; retains it in the current visit', async () => {
    const f = await fixture(); await f.pay(f.root.id); await f.serve(f.root.id);
    expect((await f.view()).orders).toHaveLength(0);
    await f.addon().expect(201);
    const table = await f.view();
    expect(table.visitOrders.map(order => order.id)).toHaveLength(2);
    expect(table.visitSummary).toMatchObject({ settledAmount: 10800, outstandingAmount: 21600 });
    const tickets = await OrdersService.getOrders({ status: ['PENDING', 'PREPARING', 'READY'] });
    expect(tickets.map(order => order.items.map((item: { menuItemId: number }) => item.menuItemId))).toEqual([[f.dishes[1].id]]);
    await expect(TablesService.updateTableStatus(f.table.id, 'DIRTY', f.staff)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('admits additions to an approved unpaid order without marking either paid', async () => {
    const f = await fixture();
    await OrdersService.authorizeReservationOrderPayLater(f.root.id, { reason: 'Approved fixture service' }, f.admin.id, f.admin.name);
    await OrdersService.updateOrderStatus(f.root.id, 'PREPARING', f.kitchen.id);
    await f.addon().expect(201);
    expect((await f.view()).visitSummary).toMatchObject({ settledAmount: 0, outstandingAmount: 32400 });
    expect(await db.orderPaymentTransaction.count()).toBe(0);
  });

  it('rejects unpaid unapproved roots, guest spoofing, wrong role, wrong table/session and customer overrides', async () => {
    const f = await fixture(); await f.addon().expect(409);
    await f.pay(f.root.id);
    await request(app).post('/api/orders').send(f.payload).expect(403);
    await f.addon({}, bearer(f.kitchen)).expect(403);
    await f.addon({ tableSessionId: randomUUID() }).expect(409);
    const other = await db.diningTable.create({ data: { tableNumber: 82, qrCodeToken: randomUUID() } });
    await f.addon({ tableId: other.id }).expect(409);
    await f.addon({ customerId: 123 }).expect(400);
    await f.addon({ orderType: 'TAKE_AWAY' }).expect(400);
    expect(await db.order.count()).toBe(1);
  });

  it('serializes duplicate retries and recovers the same receipt after release without notifying kitchen twice', async () => {
    const f = await fixture(); await f.pay(f.root.id); await f.serve(f.root.id); vi.clearAllMocks();
    const responses = await Promise.all([f.addon(), f.addon()]);
    expect(responses.map(row => row.status).sort()).toEqual([200, 201]);
    const child = responses[0].body.data.order;
    expect(responses[1].body.data.order.id).toBe(child.id);
    expect(vi.mocked(emitToRoom).mock.calls.filter(call => call[1] === 'order:new')).toHaveLength(1);
    await f.pay(child.id); await f.serve(child.id);
    await TablesService.updateTableStatus(f.table.id, 'DIRTY', f.staff);
    const replay = await f.addon().expect(200); expect(replay.body.data.order.id).toBe(child.id);
    await f.addon({ idempotencyKey: 'new-request' }).expect(409);
    await db.menuItem.update({ where: { id: f.dishes[1].id }, data: { isAvailable: false } });
    await db.diningTable.update({ where: { id: f.table.id }, data: { isActive: false } });
    expect((await f.addon().expect(200)).body.data.order.id).toBe(child.id);
    await f.addon({ items: [{ menuItemId: f.dishes[1].id, quantity: 2 }] }).expect(409);
    expect(await db.order.count()).toBe(2);
  });

  it('does not expose or reuse receipts from the previous guests', async () => {
    const f = await fixture(); await f.pay(f.root.id); await f.serve(f.root.id);
    await TablesService.updateTableStatus(f.table.id, 'DIRTY', f.staff);
    await TablesService.updateTableStatus(f.table.id, 'AVAILABLE', f.staff);
    const next = await f.create(); expect(next.tableSessionId).not.toBe(f.root.tableSessionId);
    await f.addon().expect(409);
    const view = await f.view();
    expect(view.visitOrders.map(order => order.id)).toEqual([next.id]);
    expect(view.visitSummary).toMatchObject({ settledAmount: 0, outstandingAmount: 10800 });
  });

  it('moves the whole visit including served receipts and refuses to split linked orders', async () => {
    const f = await fixture(); await f.pay(f.root.id); await f.serve(f.root.id);
    const child = (await f.addon().expect(201)).body.data.order;
    const target = await db.diningTable.create({ data: { tableNumber: 82, qrCodeToken: randomUUID() } });
    await request(app).patch(`/api/orders/${child.id}/fulfillment`).set('Authorization', bearer(f.staff))
      .send({ orderType: 'DINE_IN', tableId: target.id, expectedUpdatedAt: child.updatedAt }).expect(409);
    await TablesService.transferTable(f.table.id, target.id, f.staff);
    const moved = (await TablesService.getTableById(target.id)).table;
    expect(moved.currentSessionId).toBe(f.root.tableSessionId);
    expect(moved.visitOrders.map(order => order.id)).toEqual([f.root.id, child.id]);
    expect(moved.visitSummary).toMatchObject({ settledAmount: 10800, outstandingAmount: 21600 });
    await f.addon({ tableId: target.id, idempotencyKey: 'moved-addon' }).expect(201);
    await f.addon({ idempotencyKey: 'stale-source' }).expect(409);
    expect((await f.view()).currentSessionId).toBeNull();
  });

  it('uses payment/refund evidence and flags paid history without receipts', async () => {
    const f = await fixture(); await f.pay(f.root.id); await f.serve(f.root.id);
    await SalesReturnService.create({ orderId: f.root.id, refundMethod: 'CASH', note: 'Fixture refund', lines: [{ orderItemId: f.root.items[0].id, quantity: 1 }] }, { ...f.admin, role: 'ADMIN' }, 'addon-return');
    expect((await f.view()).visitSummary).toMatchObject({ settledAmount: 0, refundedAmount: 10800, outstandingAmount: 0 });
    await db.orderPaymentTransaction.deleteMany({ where: { orderId: f.root.id } });
    expect((await f.view()).visitSummary).toMatchObject({ settledAmount: 0, unverifiedPaidAmount: 10800 });
  });

  it('inherits the checked-in booking and applies its remaining deposit only once', async () => {
    const f = await fixture();
    const table = await db.diningTable.create({ data: { tableNumber: 82, qrCodeToken: randomUUID() } });
    const customer = await db.customer.create({ data: { code: 'ADD-CUSTOMER', name: 'Booked guest' } });
    const reservation = await db.reservation.create({ data: { code: 'ADD-BOOKING', accessToken: randomUUID(), customerId: customer.id,
      contactName: customer.name, contactPhone: '0000000000', scheduledAt: new Date(), partySize: 2, depositAmount: 15000,
      status: 'CONFIRMED', depositStatus: 'PAID', transactions: { create: { type: 'DEPOSIT', status: 'SUCCESS', amount: 15000 } }
    } });
    await ReservationsService.checkIn(reservation.id, { tableId: table.id }, f.staff.id, f.staff.name);
    const parent = (await OrdersService.createOrder({ orderType: 'DINE_IN', tableId: table.id, reservationId: reservation.id,
      items: [{ menuItemId: f.dishes[0].id, quantity: 1, selectedModifiers: [] }] }, f.staff.id)).order;
    const quote = await OrdersService.staffPaymentQuote(parent.id);
    await OrdersService.payOrder(parent.id, { expectedQuote: quote }, f.staff.id, f.staff.name, 'CASHIER');
    const child = (await f.addon({ tableId: table.id, parentOrderId: parent.id, tableSessionId: parent.tableSessionId }).expect(201)).body.data.order;
    expect(child).toMatchObject({ reservationId: reservation.id, customerId: customer.id });
    const summary = (await TablesService.getTableById(table.id)).table.visitSummary;
    expect(summary).toMatchObject({ settledAmount: 10800, outstandingAmount: 21600, availableDepositCredit: 4200, collectionEstimate: 17400 });
    const childQuote = await OrdersService.staffPaymentQuote(child.id);
    expect(childQuote).toMatchObject({ appliedDeposit: 4200, amountDue: 17400 });
    await OrdersService.payOrder(child.id, { paymentMethod: 'CASH', expectedQuote: childQuote }, f.staff.id, f.staff.name, 'CASHIER');
    expect((await TablesService.getTableById(table.id)).table.visitSummary).toMatchObject({ settledAmount: 32400, outstandingAmount: 0, availableDepositCredit: 0 });
    expect((await db.reservationDepositTransaction.aggregate({ where: { reservationId: reservation.id, type: 'APPLY_TO_BILL' }, _sum: { amount: true } }))._sum.amount).toBe(15000);
  });
});
