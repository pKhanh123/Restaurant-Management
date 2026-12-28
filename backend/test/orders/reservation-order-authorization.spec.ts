import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { seedDatabase } from '../../prisma/seed';
import { OrdersService } from '../../src/modules/orders/orders.service';
import * as socket from '../../src/lib/socket';
import { prismaTest, truncateAllTables, validateTestEnvironment, seededUserIds } from '../helpers/database';

describe('reservation order authorization and prepayment gate', () => {
  let kitchenToken: string;
  let cashierId: number;

  beforeAll(() => {
    validateTestEnvironment();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  beforeEach(async () => {
    await truncateAllTables();
    await seedDatabase(prismaTest);
    const userIds = await seededUserIds();
    cashierId = userIds.cashier;
    kitchenToken = jwt.sign(
      { sub: String(userIds.kitchen), username: 'kitchen', name: 'Bếp', role: 'KITCHEN' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );
  });

  async function reservationContext(groupId?: number) {
    const table = await prismaTest.diningTable.findFirstOrThrow({ where: { isActive: true } });
    const customer = await prismaTest.customer.create({ data: { code: `KH-ORDER-${Date.now()}`, name: 'Khách đặt bàn', phone: `090${String(Date.now()).slice(-7)}`, groupId } });
    const policy = await prismaTest.reservationPolicy.findFirstOrThrow({ where: { isActive: true } });
    const reservation = await prismaTest.reservation.create({ data: {
      code: `BK-ORDER-${Date.now()}`, accessToken: `reservation-order-token-${Date.now()}`,
      customerId: customer.id, policyId: policy.id, tableId: table.id,
      scheduledAt: new Date(Date.now() + 60 * 60 * 1000), partySize: 2,
      contactName: customer.name, contactPhone: customer.phone!, status: 'CHECKED_IN', depositStatus: 'PAID',
      depositAmount: 300000, checkedInAt: new Date(), checkedInByUserId: cashierId
    } });
    await prismaTest.reservationDepositTransaction.create({ data: {
      reservationId: reservation.id, type: 'DEPOSIT', status: 'SUCCESS', amount: 300000,
      paymentMethod: 'BANK_TRANSFER', externalReference: `ORDER-BOOKING-DEPOSIT-${reservation.id}`
    } });
    return { table, customer, reservation };
  }

  async function eligibleItem() {
    const item = await prismaTest.menuItem.findFirstOrThrow({ where: { isAvailable: true, basePrice: { gt: 100000 }, modifierGroups: { none: { isRequired: true } } } });
    return prismaTest.menuItem.update({ where: { id: item.id }, data: { trackStock: true, stockQuantity: 10 } });
  }

  async function createGuestOrder() {
    const { table, reservation } = await reservationContext();
    const item = await eligibleItem();
    const created = await request(app).post('/api/orders').send({
      orderType: 'DINE_IN', qrCodeToken: table.qrCodeToken, reservationAccessToken: reservation.accessToken,
      items: [{ menuItemId: item.id, quantity: 3 }]
    });
    return { created, item };
  }

  async function cashierAuth(role: 'CASHIER' | 'ADMIN' = 'CASHIER') {
    const cashier = await prismaTest.user.findFirstOrThrow({ where: { role } });
    return jwt.sign(
      { sub: String(cashier.id), username: cashier.username, name: cashier.name, role: cashier.role },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );
  }

  it('withholds POS takeaway from the kitchen until paid or approved by an administrator', async () => {
    const item = await eligibleItem();
    const cashier = 'Bearer ' + await cashierAuth();
    const admin = 'Bearer ' + await cashierAuth('ADMIN');
    const kitchen = 'Bearer ' + kitchenToken;
    const create = async () => {
      const res = await request(app).post('/api/orders').set('Authorization', cashier).send({
        orderType: 'TAKE_AWAY', items: [{ menuItemId: item.id, quantity: 1 }]
      }).expect(201);
      return res.body.data.order.id as number;
    };
    const status = (id: number) => request(app).patch('/api/orders/' + id + '/status')
      .set('Authorization', kitchen).send({ status: 'PREPARING' });
    const getKitchen = async () => (await request(app).get('/api/orders?status=PENDING')
      .set('Authorization', kitchen).expect(200)).body.data;
    const id = await create();
    expect(await getKitchen()).not.toContainEqual(expect.objectContaining({ id }));
    await status(id).expect(409);
    const approve = (actor: string) => request(app).post('/api/orders/' + id + '/pay-later')
      .set('Authorization', actor).send({ reason: 'Manager-approved exception' });
    await approve(cashier).expect(403);
    const before = (await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity;
    const approved = await approve(admin).expect(200);
    expect(approved.body.data).toMatchObject({ paymentStatus: 'UNPAID', payLaterAuthorized: true });
    expect(await getKitchen()).toContainEqual(expect.objectContaining({ id, payLaterAuthorized: true }));
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity).toBe(before);
    await status(id).expect(200);
    const audit = await prismaTest.auditLog.findFirstOrThrow({ where: { targetType: 'Order', targetId: id, action: 'ORDER_PAY_LATER_AUTHORIZED' } });
    expect(audit.metadata).toMatchObject({ reason: 'Manager-approved exception' });
    const paid = await create();
    const receipt = await request(app).post('/api/orders/' + paid + '/pay').set('Authorization', cashier).send({ paymentMethod: 'CASH' }).expect(200);
    expect(receipt.body.data.order.items[0].menuItemName).toBe(item.name);
    expect(await getKitchen()).toContainEqual(expect.objectContaining({ id: paid, paymentStatus: 'PAID' }));
    await status(paid).expect(200);
  });

  it('rejects a guest QR order without a checked-in reservation before creating an order', async () => {
    const table = await prismaTest.diningTable.findFirstOrThrow({ where: { isActive: true } });
    const item = await eligibleItem();
    const stockBefore = item.stockQuantity;

    const response = await request(app).post('/api/orders').send({
      orderType: 'DINE_IN', qrCodeToken: table.qrCodeToken,
      items: [{ menuItemId: item.id, quantity: 1 }]
    });

    expect(response.status).toBe(409);
    expect(await prismaTest.order.count()).toBe(0);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity).toBe(stockBefore);
  });

  it('keeps a checked-in guest order out of the kitchen until payment is confirmed', async () => {
    const { created, item } = await createGuestOrder();
    const stockBefore = item.stockQuantity;
    const bypassPayment = await request(app).post(`/api/orders/${created.body.data.order.id}/pay`)
      .set('Authorization', `Bearer ${await cashierAuth()}`).send({ paymentMethod: 'BANK_TRANSFER' });
    const kitchen = await request(app).get('/api/orders').set('Authorization', `Bearer ${kitchenToken}`);

    expect(created.status).toBe(201);
    expect(bypassPayment.status).toBe(409);
    expect(created.body.data.order.paymentStatus).toBe('UNPAID');
    expect(kitchen.body.data).not.toContainEqual(expect.objectContaining({ id: created.body.data.order.id }));
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity).toBe(stockBefore);
  });

  it('quotes an unpaid QR order without declaring a transfer or preventing expiry', async () => {
    const { created, item } = await createGuestOrder();
    const order = created.body.data.order;
    const { accessToken } = await prismaTest.reservation.findUniqueOrThrow({ where: { id: order.reservationId } });
    const path = `/api/orders/${order.id}`;
    const body = { reservationAccessToken: accessToken };
    await request(app).post(`${path}/payment-quote`).send({ reservationAccessToken: 'not-a-valid-reservation-token-123456789' }).expect(404);
    for (let i = 0; i < 2; i++) {
      const quote = await request(app).post(`${path}/payment-quote`).send(body).expect(200);
      expect(quote.body.data).toMatchObject({
        paymentStatus: 'UNPAID', amountDue: order.finalAmount - 300000, transferContent: `THU ${order.code}`,
        order: { id: order.id, paymentStatus: 'UNPAID' }
      });
    }
    const queue = await request(app).get('/api/orders/payment-confirmations').set('Authorization', `Bearer ${await cashierAuth()}`);
    expect(queue.body.data).toContainEqual(expect.objectContaining({ id: order.id, paymentStatus: 'UNPAID', paymentDeclaration: null }));
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: order.id } })).toBe(0);
    expect(await prismaTest.auditLog.count({ where: { action: 'RESERVATION_ORDER_PAYMENT_DECLARED', targetId: order.id } })).toBe(0);
    expect(await prismaTest.reservationDepositTransaction.count({ where: { orderId: order.id } })).toBe(0);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity).toBe(item.stockQuantity);

    await prismaTest.order.update({ where: { id: order.id }, data: { createdAt: new Date(Date.now() - 65 * 60 * 1000) } });
    expect((await OrdersService.autoCancelExpiredOrders(60)).cancelledOrderIds).toContain(order.id);
    await request(app).post(`${path}/payment-declaration`).send(body).expect(409);
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: order.id } })).toBe(0);
  });

  it('blocks quoting a transfer after stock drops without disclosing ingredient details', async () => {
    const { created, item } = await createGuestOrder();
    expect(created.status).toBe(201);
    const order = created.body.data.order;
    const { accessToken } = await prismaTest.reservation.findUniqueOrThrow({ where: { id: order.reservationId } });
    const ingredient = await prismaTest.ingredient.create({
      data: { sku: 'PRIVATE-QTY-TEST', name: 'Nguyên liệu nội bộ', unit: 'gram', currentStock: 2, costPerUnit: 2 }
    });
    await prismaTest.menuItemIngredient.create({
      data: { menuItemId: item.id, ingredientId: ingredient.id, quantityRequired: 2 }
    });
    const response = await request(app).post(`/api/orders/${order.id}/payment-quote`)
      .send({ reservationAccessToken: accessToken }).expect(409);
    expect(response.body.error.message).toContain('Không đủ nguyên liệu');
    expect(response.body.error.message).not.toContain(ingredient.name);
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: order.id } })).toBe(0);
    expect((await prismaTest.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('UNPAID');
  });

  it('records one transfer on concurrent reports and hides the declaration after rejection', async () => {
    const { created } = await createGuestOrder();
    const order = created.body.data.order;
    const { accessToken } = await prismaTest.reservation.findUniqueOrThrow({ where: { id: order.reservationId } });
    const path = `/api/orders/${order.id}`;
    const body = { reservationAccessToken: accessToken };
    const expectedAmount = order.finalAmount - 300000;
    await request(app).post(`${path}/payment-declaration`).send({ ...body, expectedAmount: expectedAmount + 1 }).expect(409);
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: order.id } })).toBe(0);
    const report = () => request(app).post(`${path}/payment-declaration`).send({ ...body, expectedAmount }).expect(200);
    await Promise.all([report(), report()]);
    const repeat = await request(app).post(`${path}/payment-quote`).send(body).expect(200);
    expect(repeat.body.data).toMatchObject({ paymentStatus: 'WAITING_CONFIRMATION', amountDue: expectedAmount, paymentInstructions: null });
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: order.id, status: 'PENDING' } })).toBe(1);
    expect(await prismaTest.auditLog.count({ where: { action: 'RESERVATION_ORDER_PAYMENT_DECLARED', targetId: order.id } })).toBe(1);

    const auth = `Bearer ${await cashierAuth()}`;
    await request(app).post(`${path}/payment/reject`).set('Authorization', auth).send({ reason: 'Không có giao dịch' }).expect(200);
    const queue = await request(app).get('/api/orders/payment-confirmations').set('Authorization', auth);
    expect(queue.body.data).toContainEqual(expect.objectContaining({ id: order.id, paymentStatus: 'UNPAID', paymentDeclaration: null }));
    const reopened = await request(app).post(`${path}/payment-quote`).send(body).expect(200);
    expect(reopened.body.data.paymentStatus).toBe('UNPAID');
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: order.id, status: 'PENDING' } })).toBe(1);
  });

  it('shows declared reservation prepayments in a cashier-only confirmation queue without exposing guest tokens', async () => {
    const { created } = await createGuestOrder();
    const order = created.body.data.order;
    const reservation = await prismaTest.reservation.findUniqueOrThrow({ where: { id: order.reservationId } });
    await request(app).post(`/api/orders/${order.id}/payment-declaration`).send({ reservationAccessToken: reservation.accessToken });

    const cashierToken = await cashierAuth();
    const queue = await request(app).get('/api/orders/payment-confirmations').set('Authorization', `Bearer ${cashierToken}`);
    const kitchenQueue = await request(app).get('/api/orders/payment-confirmations').set('Authorization', `Bearer ${kitchenToken}`);

    expect(queue.status).toBe(200);
    expect(queue.body.data).toContainEqual(expect.objectContaining({
      id: order.id, paymentStatus: 'WAITING_CONFIRMATION', reservationId: reservation.id
    }));
    expect(JSON.stringify(queue.body.data)).not.toContain(reservation.accessToken);
    expect(kitchenQueue.status).toBe(403);
  });

  it('lets only admin explicitly authorize a checked-in guest order to pay later', async () => {
    const { created, item } = await createGuestOrder();
    const order = created.body.data.order;
    const beforeStock = (await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity;
    const cashierToken = await cashierAuth();
    const denied = await request(app).post(`/api/orders/${order.id}/pay-later`).set('Authorization', `Bearer ${kitchenToken}`).send({ reason: 'Khách thân thiết' });
    const deniedCashier = await request(app).post(`/api/orders/${order.id}/pay-later`).set('Authorization', `Bearer ${cashierToken}`).send({ reason: 'Khách thân thiết, thu ngân xác nhận trả sau' });
    const approved = await request(app).post(`/api/orders/${order.id}/pay-later`).set('Authorization', `Bearer ${await cashierAuth('ADMIN')}`).send({ reason: 'Khách thân thiết, thu ngân xác nhận trả sau' });
    const kitchen = await request(app).get('/api/orders').set('Authorization', `Bearer ${kitchenToken}`);

    expect(denied.status).toBe(403);
    expect(deniedCashier.status).toBe(403);
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({ paymentStatus: 'UNPAID', payLaterAuthorized: true });
    const { accessToken } = await prismaTest.reservation.findUniqueOrThrow({ where: { id: order.reservationId } });
    for (const action of ['payment-quote', 'payment-declaration']) {
      await request(app).post(`/api/orders/${order.id}/${action}`).send({ reservationAccessToken: accessToken }).expect(409);
    }
    expect(kitchen.body.data).toContainEqual(expect.objectContaining({ id: order.id }));
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity).toBe(beforeStock - 3);
    expect(await prismaTest.auditLog.count({ where: { targetType: 'Order', targetId: order.id, action: 'RESERVATION_ORDER_PAY_LATER_AUTHORIZED' } })).toBe(1);

    const expectedQuote = (await request(app).get(`/api/orders/${order.id}/staff-payment-quote`).set('Authorization', `Bearer ${cashierToken}`).expect(200)).body.data;
    const settled = await request(app).post(`/api/orders/${order.id}/pay`).set('Authorization', `Bearer ${cashierToken}`).send({ paymentMethod: 'CASH', expectedQuote });
    expect(settled.status).toBe(200);
    expect(settled.body.data.order.paymentStatus).toBe('PAID');
    expect(await prismaTest.reservationDepositTransaction.count({ where: { reservationId: order.reservationId, orderId: order.id, type: 'APPLY_TO_BILL', status: 'SUCCESS', amount: 300000 } })).toBe(1);
  });

  it('releases a guest order to kitchen only after staff confirms the exact bank transfer', async () => {
    const emitToRoom = vi.spyOn(socket, 'emitToRoom');
    const emitToAll = vi.spyOn(socket, 'emitToAll');
    const { created, item } = await createGuestOrder();
    expect(created.status).toBe(201);
    const order = created.body.data.order;
    const cashier = await prismaTest.user.create({ data: { username: `order-cashier-${Date.now()}`, passwordHash: 'hash', name: 'Thu ngân', role: 'CASHIER' } });
    const cashierToken = jwt.sign(
      { sub: String(cashier.id), username: cashier.username, name: cashier.name, role: cashier.role },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );
    const reservation = await prismaTest.reservation.findUniqueOrThrow({ where: { id: order.reservationId } });
    const stockBefore = (await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity;

    const declaration = await request(app).post(`/api/orders/${order.id}/payment-declaration`).send({ reservationAccessToken: reservation.accessToken });
    const waitingOrders = await request(app).get('/api/orders').set('Authorization', `Bearer ${kitchenToken}`);
    const confirmation = await request(app)
      .post(`/api/orders/${order.id}/payment/confirm`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ amount: order.finalAmount - 300000, externalReference: 'ORDER-BANK-RECEIPT-001' });
    const releasedOrders = await request(app).get('/api/orders').set('Authorization', `Bearer ${kitchenToken}`);

    expect(declaration.status).toBe(200);
    expect(declaration.body.data).toMatchObject({ paymentStatus: 'WAITING_CONFIRMATION', amountDue: order.finalAmount - 300000 });
    expect(waitingOrders.body.data).not.toContainEqual(expect.objectContaining({ id: order.id }));
    expect(confirmation.status).toBe(200);
    expect(confirmation.body.data.paymentStatus).toBe('PAID');
    expect(emitToRoom.mock.calls.filter(([, event]) => event === 'order:new')).toEqual([
      ['restaurant:staff', 'order:new', { order: expect.objectContaining({ id: order.id, paymentStatus: 'PAID' }) }]
    ]);
    expect(emitToAll.mock.calls.some(([event]) => event === 'order:new')).toBe(false);
    expect(releasedOrders.body.data).toContainEqual(expect.objectContaining({ id: order.id }));
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: item.id } })).stockQuantity).toBe(stockBefore - 3);
    expect(await prismaTest.reservationDepositTransaction.count({ where: { reservationId: order.reservationId, orderId: order.id, type: 'APPLY_TO_BILL', status: 'SUCCESS', amount: 300000 } })).toBe(1);
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: order.id, status: 'SUCCESS', externalReference: 'ORDER-BANK-RECEIPT-001' } })).toBe(1);

    const duplicate = await request(app)
      .post(`/api/orders/${order.id}/payment/confirm`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ amount: order.finalAmount - 300000, externalReference: 'ORDER-BANK-RECEIPT-001' });
    expect(duplicate.status).toBe(409);
    expect(await prismaTest.reservationDepositTransaction.count({ where: { reservationId: order.reservationId, orderId: order.id, type: 'APPLY_TO_BILL' } })).toBe(1);
  });

  it('requires an active customer for an explicit staff pay-later override', async () => {
    const table = await prismaTest.diningTable.findFirstOrThrow({ where: { isActive: true } });
    const item = await eligibleItem();
    const response = await request(app).post('/api/orders').set('Authorization', `Bearer ${await cashierAuth('ADMIN')}`).send({
      orderType: 'DINE_IN', tableId: table.id, payLaterOverride: true, payLaterReason: 'Khách thân thiết được trả sau', customerId: 999999,
      items: [{ menuItemId: item.id, quantity: 1 }]
    });

    expect(response.status).toBe(400);
    expect(await prismaTest.order.count()).toBe(0);
  });

  it('applies customer-group prices and announces a staff pay-later order only to staff', async () => {
    const emitToRoom = vi.spyOn(socket, 'emitToRoom');
    const emitToAll = vi.spyOn(socket, 'emitToAll');
    const group = await prismaTest.customerGroup.create({ data: { code: `VIP-${Date.now()}`, name: `Khách VIP ${Date.now()}` } });
    const { table, customer } = await reservationContext(group.id);
    const item = await eligibleItem();
    const priceList = await prismaTest.priceList.create({ data: {
      code: `GROUP-${group.id}`, name: `Bảng giá VIP ${group.id}`, type: 'CUSTOM', scopeType: 'CUSTOMER_GROUP', scopeKey: String(group.id), isActive: true
    } });
    await prismaTest.priceListItem.create({ data: { priceListId: priceList.id, menuItemId: item.id, salePrice: 50000 } });

    const response = await request(app).post('/api/orders').set('Authorization', `Bearer ${await cashierAuth('ADMIN')}`).send({
      orderType: 'DINE_IN', tableId: table.id, payLaterOverride: true, payLaterReason: 'Khách VIP được trả sau', customerId: customer.id,
      items: [{ menuItemId: item.id, quantity: 1 }]
    });

    expect(response.status).toBe(201);
    expect(response.body.data.order.customerId).toBe(customer.id);
    expect(response.body.data.order.priceListId).toBe(priceList.id);
    expect(response.body.data.order.items[0].unitPrice).toBe(50000);
    expect(emitToRoom.mock.calls.filter(([, event]) => event === 'order:new')).toEqual([
      ['restaurant:staff', 'order:new', { order: expect.objectContaining({ id: response.body.data.order.id, payLaterAuthorized: true }) }]
    ]);
    expect(emitToAll.mock.calls.some(([event]) => event === 'order:new')).toBe(false);
  });

  it('deducts BOM ingredients when a guest QR order is paid by bank-transfer confirmation or 100% deposit', async () => {
    // Case 1: Bank transfer confirmation (order > 300k deposit)
    const { created, item } = await createGuestOrder();
    const order = created.body.data.order;
    const boms = await prismaTest.menuItemIngredient.findMany({ where: { menuItemId: item.id } });
    expect(boms.length).toBeGreaterThan(0);

    const beforeStocks = new Map(
      (await prismaTest.ingredient.findMany({ where: { id: { in: boms.map(b => b.ingredientId) } } }))
        .map(ing => [ing.id, ing.currentStock])
    );

    const reservation = await prismaTest.reservation.findUniqueOrThrow({ where: { id: order.reservationId } });
    await request(app).post(`/api/orders/${order.id}/payment-declaration`).send({ reservationAccessToken: reservation.accessToken });

    // Still waiting confirmation -> BOM not deducted yet
    expect(await prismaTest.inventoryTransaction.count({ where: { orderId: order.id, type: 'AUTO_DEDUCT' } })).toBe(0);

    const cashierToken = await cashierAuth();
    const confirmRes = await request(app)
      .post(`/api/orders/${order.id}/payment/confirm`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ amount: order.finalAmount - 300000, externalReference: `QR-BOM-BANK-${order.id}` });
    expect(confirmRes.status).toBe(200);

    for (const bom of boms) {
      const updatedIng = await prismaTest.ingredient.findUniqueOrThrow({ where: { id: bom.ingredientId } });
      expect(updatedIng.currentStock).toBeCloseTo(beforeStocks.get(bom.ingredientId)! - bom.quantityRequired * 3, 5);
    }
    expect(await prismaTest.inventoryTransaction.count({ where: { orderId: order.id, type: 'AUTO_DEDUCT' } })).toBe(boms.length);

    // Case 2: 100% covered by deposit (order <= 300k deposit)
    const ctx2 = await reservationContext();
    const cheapItem = await prismaTest.menuItem.findFirstOrThrow({
      where: { isAvailable: true, basePrice: { lt: 60000 }, modifierGroups: { none: { isRequired: true } } }
    });
    await prismaTest.menuItem.update({ where: { id: cheapItem.id }, data: { trackStock: true, stockQuantity: 8 } });
    const cheapBoms = await prismaTest.menuItemIngredient.findMany({ where: { menuItemId: cheapItem.id } });
    const cheapBeforeStocks = new Map(
      (await prismaTest.ingredient.findMany({ where: { id: { in: cheapBoms.map(b => b.ingredientId) } } }))
        .map(ing => [ing.id, ing.currentStock])
    );

    const createdDepositOrder = await request(app).post('/api/orders').send({
      orderType: 'DINE_IN',
      qrCodeToken: ctx2.table.qrCodeToken,
      reservationAccessToken: ctx2.reservation.accessToken,
      items: [{ menuItemId: cheapItem.id, quantity: 2 }]
    });
    expect(createdDepositOrder.status).toBe(201);
    const depositOrderId = createdDepositOrder.body.data.order.id;

    const autoPaidRes = await request(app)
      .post(`/api/orders/${depositOrderId}/payment-quote`)
      .send({ reservationAccessToken: ctx2.reservation.accessToken });
    expect(autoPaidRes.status).toBe(200);
    expect(autoPaidRes.body.data).toMatchObject({ paymentStatus: 'PAID', amountDue: 0, paymentInstructions: null });
    expect(await prismaTest.orderPaymentTransaction.count({ where: { orderId: depositOrderId } })).toBe(0);
    expect(await prismaTest.reservationDepositTransaction.count({ where: { orderId: depositOrderId, type: 'APPLY_TO_BILL' } })).toBe(1);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: cheapItem.id } })).stockQuantity).toBe(6);

    for (const bom of cheapBoms) {
      const updatedIng = await prismaTest.ingredient.findUniqueOrThrow({ where: { id: bom.ingredientId } });
      expect(updatedIng.currentStock).toBeCloseTo(cheapBeforeStocks.get(bom.ingredientId)! - bom.quantityRequired * 2, 5);
    }
    expect(await prismaTest.inventoryTransaction.count({ where: { orderId: depositOrderId, type: 'AUTO_DEDUCT' } })).toBe(cheapBoms.length);
  });

  it('preserves stock on QR void and retains declared payments pending reconciliation', async () => {
    // 1. Rejects guest QR order upfront if requested quantity exceeds current tracked stock
    const ctxReject = await reservationContext();
    const scarceItem = await eligibleItem(); // stockQuantity = 10
    const overStockRes = await request(app).post('/api/orders').send({
      orderType: 'DINE_IN',
      qrCodeToken: ctxReject.table.qrCodeToken,
      reservationAccessToken: ctxReject.reservation.accessToken,
      items: [{ menuItemId: scarceItem.id, quantity: 11 }]
    });
    expect(overStockRes.status).toBe(400);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: scarceItem.id } })).stockQuantity).toBe(10);

    // 2. Manual void on unconfirmed guest QR order keeps stock at 10 (not 13)
    const admin = await prismaTest.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
    const { created: unconfirmedVoid, item: voidItem } = await createGuestOrder(); // stockQuantity = 10, quantity = 3
    await OrdersService.voidOrder(unconfirmedVoid.body.data.order.id, { reason: 'Khách đổi ý chưa thanh toán' }, admin.id, admin.name);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: voidItem.id } })).stockQuantity).toBe(10);
    const voidCancelRows = await prismaTest.orderItemCancellation.findMany({ where: { orderId: unconfirmedVoid.body.data.order.id } });
    expect(voidCancelRows).toEqual([expect.objectContaining({ inventoryEffect: 'NONE' })]);

    // 3. A declared payment is held for reconciliation; timeout changes neither order nor stock
    const ctxTimeout = await reservationContext();
    await prismaTest.menuItem.update({ where: { id: voidItem.id }, data: { trackStock: true, stockQuantity: 10 } });
    const waitingRes = await request(app).post('/api/orders').send({
      orderType: 'DINE_IN',
      qrCodeToken: ctxTimeout.table.qrCodeToken,
      reservationAccessToken: ctxTimeout.reservation.accessToken,
      items: [{ menuItemId: voidItem.id, quantity: 4 }]
    });
    const waitingOrderId = waitingRes.body.data.order.id;
    await request(app).post(`/api/orders/${waitingOrderId}/payment-declaration`).send({ reservationAccessToken: ctxTimeout.reservation.accessToken });
    const expiredAt = new Date(Date.now() - 65 * 60 * 1000);
    await prismaTest.order.update({ where: { id: waitingOrderId }, data: { createdAt: expiredAt, updatedAt: expiredAt } });

    const autoCancelled = await OrdersService.autoCancelExpiredOrders(60);
    expect(autoCancelled.cancelledOrderIds).not.toContain(waitingOrderId);
    expect(await prismaTest.order.findUniqueOrThrow({ where: { id: waitingOrderId } })).toMatchObject({
      status: 'PENDING', paymentStatus: 'WAITING_CONFIRMATION', cancelledAt: null,
    });
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: voidItem.id } })).stockQuantity).toBe(10);
    const timeoutCancelRows = await prismaTest.orderItemCancellation.findMany({ where: { orderId: waitingOrderId } });
    expect(timeoutCancelRows).toEqual([]);

    // 4. Voiding a pay-later authorized guest QR order DOES restore reserved stock back to 10
    const ctxPayLater = await reservationContext();
    const payLaterOrderRes = await request(app).post('/api/orders').send({
      orderType: 'DINE_IN',
      qrCodeToken: ctxPayLater.table.qrCodeToken,
      reservationAccessToken: ctxPayLater.reservation.accessToken,
      items: [{ menuItemId: voidItem.id, quantity: 2 }]
    });
    const payLaterOrderId = payLaterOrderRes.body.data.order.id;

    await request(app)
      .post(`/api/orders/${payLaterOrderId}/pay-later`)
      .set('Authorization', `Bearer ${await cashierAuth('ADMIN')}`)
      .send({ reason: 'Cho phép trả sau rồi hủy đơn' });
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: voidItem.id } })).stockQuantity).toBe(8);

    await OrdersService.voidOrder(payLaterOrderId, { reason: 'Hủy sau khi cấp trả sau' }, admin.id, admin.name);
    expect((await prismaTest.menuItem.findUniqueOrThrow({ where: { id: voidItem.id } })).stockQuantity).toBe(10);
    const payLaterCancelRows = await prismaTest.orderItemCancellation.findMany({ where: { orderId: payLaterOrderId } });
    expect(payLaterCancelRows).toEqual([expect.objectContaining({ inventoryEffect: 'RESTORED' })]);
  });
});
