import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app';
import { prismaTest, validateTestEnvironment, truncateAllTables, seededUserIds } from '../helpers/database';
import { seedDatabase } from '../../prisma/seed';
import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env';

describe('Dine-In Orders & Tables API (Task 9 - Smart Dine-In)', () => {
  let cashierToken: string;
  let adminToken: string;

  beforeAll(async () => {
    validateTestEnvironment();
    await truncateAllTables();
    await seedDatabase(prismaTest);
    const userIds = await seededUserIds();

    cashierToken = jwt.sign(
      { sub: String(userIds.cashier), username: 'cashier', name: 'Cashier', role: 'CASHIER' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );

    adminToken = jwt.sign(
      { sub: String(userIds.admin), username: 'admin', name: 'Admin', role: 'ADMIN' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );
  });

  afterAll(async () => {
    await prismaTest.$disconnect();
  });

  it('GET /api/tables tra ve danh sach 12 ban an voi trang thai mac dinh AVAILABLE', async () => {
    const res = await request(app)
      .get('/api/tables')
      .set('Authorization', `Bearer ${cashierToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body.data).toHaveProperty('tables');
    expect(Array.isArray(res.body.data.tables)).toBe(true);
    expect(res.body.data.tables.length).toBeGreaterThanOrEqual(12);

    const table1 = res.body.data.tables[0];
    expect(table1).toHaveProperty('id');
    expect(table1).toHaveProperty('tableNumber', 1);
    expect(table1).toHaveProperty('qrCodeToken');
    expect(table1).toHaveProperty('status', 'AVAILABLE');
  });

  it('GET /api/tables/:id tra ve thong tin ban an theo ID', async () => {
    const table = await prismaTest.diningTable.findFirst({ where: { tableNumber: 4 } });
    expect(table).not.toBeNull();

    const res = await request(app)
      .get(`/api/tables/${table!.id}`)
      .set('Authorization', `Bearer ${cashierToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.table.tableNumber).toBe(4);
    expect(res.body.data.table.status).toBe('AVAILABLE');
  });

  it('GET /api/tables/qr/:token chi tra context cua ban QR va khong lo token', async () => {
    const table = await prismaTest.diningTable.findFirstOrThrow({ where: { tableNumber: 11 } });

    const res = await request(app).get(`/api/tables/qr/${table.qrCodeToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.table.tableNumber).toBe(11);
    expect(res.body.data.table).not.toHaveProperty('qrCodeToken');
  });

  it('GET /api/tables/by-number/:tableNumber tra ve thong tin ban va qrCodeToken cho khach goi mon', async () => {
    const table = await prismaTest.diningTable.findFirstOrThrow({ where: { tableNumber: 4 } });

    const res = await request(app).get('/api/tables/by-number/4');

    expect(res.status).toBe(200);
    expect(res.body.data.table.tableNumber).toBe(4);
    expect(res.body.data.qrCodeToken).toBe(table.qrCodeToken);
  });

  it('GET /api/tables/public tra ve danh sach ban kem qrCodeToken de in ma QR', async () => {
    const res = await request(app).get('/api/tables/public');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.tables)).toBe(true);
    expect(res.body.data.tables.length).toBeGreaterThanOrEqual(12);
    expect(res.body.data.tables[0]).toHaveProperty('qrCodeToken');
  });

  it('POST /api/orders requires a checked-in, prepaid reservation before guest ordering', async () => {
    const table = await prismaTest.diningTable.findFirstOrThrow({ where: { tableNumber: 12 } });
    const item = await prismaTest.menuItem.findFirstOrThrow({
      where: {
        isAvailable: true,
        modifierGroups: { none: { isRequired: true } }
      }
    });

    const res = await request(app)
      .post('/api/orders')
      .send({
        tableId: table.id,
        orderType: 'DINE_IN',
        items: [{ menuItemId: item.id, quantity: 1 }]
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('POST /api/orders rejects a valid table QR without a checked-in reservation token', async () => {
    const table = await prismaTest.diningTable.findFirstOrThrow({ where: { tableNumber: 11 } });
    const item = await prismaTest.menuItem.findFirstOrThrow({
      where: {
        isAvailable: true,
        modifierGroups: { none: { isRequired: true } }
      }
    });

    const res = await request(app)
      .post('/api/orders')
      .send({
        qrCodeToken: table.qrCodeToken,
        orderType: 'DINE_IN',
        items: [{ menuItemId: item.id, quantity: 1 }]
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('POST /api/orders tao don hang An tai ban (Dine-in) thanh cong, tinh dung VAT 8% va chuyen ban sang OCCUPIED', async () => {
    const table = await prismaTest.diningTable.findFirst({ where: { tableNumber: 4 } });
    const item = await prismaTest.menuItem.findFirst({
      where: { isAvailable: true },
      include: { modifierGroups: { include: { options: true } } }
    });
    expect(table).not.toBeNull();
    expect(item).not.toBeNull();

    // Chon modifier option neu co
    const selectedMods: any[] = [];
    let expectedModDelta = 0;
    if (item!.modifierGroups.length > 0) {
      const group = item!.modifierGroups[0];
      const opt = group.options[0];
      selectedMods.push({
        modifierGroupId: group.id,
        optionId: opt.id
      });
      expectedModDelta = opt.priceDelta;
    }

    const idempotencyKey = `test-idemp-key-dinein-${Date.now()}-${Math.random()}`;
    const orderPayload = {
      tableId: table!.id,
      qrCodeToken: table!.qrCodeToken,
      orderType: 'DINE_IN',
      idempotencyKey,
      notes: 'Ít đá, không hành',
      items: [
        {
          menuItemId: item!.id,
          quantity: 2,
          selectedModifiers: selectedMods,
          notes: 'Chiên giòn'
        }
      ]
    };

    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send(orderPayload);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('data');
    const createdOrder = res.body.data.order;
    expect(createdOrder.tableId).toBe(table!.id);
    expect(createdOrder.status).toBe('PENDING');
    expect(createdOrder.paymentStatus).toBe('UNPAID'); // Khach an xong moi thanh toan
    expect(createdOrder.items.length).toBe(1);

    // Kiem tra gia tinh toan
    const expectedUnitPrice = item!.basePrice + expectedModDelta;
    const expectedTotal = expectedUnitPrice * 2;
    const expectedVat = Math.round(expectedTotal * 0.08); // 8% VAT
    const expectedFinal = expectedTotal + expectedVat;

    expect(createdOrder.totalAmount).toBe(expectedTotal);
    expect(createdOrder.vatAmount).toBe(expectedVat);
    expect(createdOrder.finalAmount).toBe(expectedFinal);

    // Kiem tra Table 4 chuyen sang OCCUPIED trong DB
    const updatedTable = await prismaTest.diningTable.findUnique({ where: { id: table!.id } });
    expect(updatedTable?.status).toBe('OCCUPIED');
    expect(updatedTable?.currentOrderId).toBe(createdOrder.id);
  });

  it('POST /api/orders tu choi tao don neu chua chon modifier bat buoc (isRequired: true)', async () => {
    const table = await prismaTest.diningTable.findFirst({ where: { tableNumber: 5 } });
    // Tim mon co modifier bat buoc
    const itemWithReqMod = await prismaTest.menuItem.findFirst({
      where: {
        isAvailable: true,
        modifierGroups: { some: { isRequired: true } }
      },
      include: { modifierGroups: true }
    });

    if (itemWithReqMod) {
      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          tableId: table!.id,
          qrCodeToken: table!.qrCodeToken,
          orderType: 'DINE_IN',
          items: [
            {
              menuItemId: itemWithReqMod.id,
              quantity: 1,
              selectedModifiers: [] // Khong truyen modifier bat buoc
            }
          ]
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('POST /api/orders tu choi tao don neu mon an da bi bao het (86d)', async () => {
    const table = await prismaTest.diningTable.findFirst({ where: { tableNumber: 6 } });
    // Danh dau 1 mon het hang
    const item = await prismaTest.menuItem.findFirst();
    await prismaTest.menuItem.update({
      where: { id: item!.id },
      data: { isAvailable: false }
    });

    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        tableId: table!.id,
        qrCodeToken: table!.qrCodeToken,
        orderType: 'DINE_IN',
        items: [
          {
            menuItemId: item!.id,
            quantity: 1
          }
        ]
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');

    // Restore lai trang thai
    await prismaTest.menuItem.update({
      where: { id: item!.id },
      data: { isAvailable: true }
    });
  });

  it('POST /api/orders giu nguyen tinh Idempotent khi gui lai cung idempotencyKey', async () => {
    const table = await prismaTest.diningTable.findFirst({ where: { tableNumber: 7 } });
    const item = await prismaTest.menuItem.findFirst({
      where: {
        isAvailable: true,
        modifierGroups: { none: { isRequired: true } }
      }
    });
    const idempKey = 'unique-idemp-key-repeat-test-999';

    const payload = {
      tableId: table!.id,
      qrCodeToken: table!.qrCodeToken,
      orderType: 'DINE_IN',
      idempotencyKey: idempKey,
      items: [{ menuItemId: item!.id, quantity: 1 }]
    };

    // Lan 1
    const res1 = await request(app).post('/api/orders').set('Authorization', `Bearer ${cashierToken}`).send(payload);
    expect(res1.status).toBe(201);
    const orderId1 = res1.body.data.order.id;

    // Lan 2 voi cung idempotencyKey
    const res2 = await request(app).post('/api/orders').set('Authorization', `Bearer ${cashierToken}`).send(payload);
    expect(res2.status).toBe(200);
    expect(res2.body.data.order.id).toBe(orderId1);
  });

  it('POST /api/orders/:id/pay thu tien nhung giu ban khi bep chua phuc vu', async () => {
    const table = await prismaTest.diningTable.findFirst({ where: { tableNumber: 4 } });
    const activeOrder = await prismaTest.order.findFirst({
      where: { tableId: table!.id, paymentStatus: 'UNPAID' }
    });
    expect(activeOrder).not.toBeNull();

    const res = await request(app)
      .post(`/api/orders/${activeOrder!.id}/pay`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        paymentMethod: 'CASH'
      });

    expect(res.status).toBe(200);
    expect(res.body.data.order.paymentStatus).toBe('PAID');
    expect(res.body.data.order.paymentMethod).toBe('CASH');

    // Settlement does not complete fulfillment; the paid pending order still occupies the table.
    const tableAfterPay = await prismaTest.diningTable.findUnique({ where: { id: table!.id } });
    expect(tableAfterPay?.status).toBe('OCCUPIED');
    expect(tableAfterPay?.currentOrderId).toBe(activeOrder!.id);
    expect(res.body.data.order.status).toBe('PENDING');
    expect(res.body.data.order.completedAt).toBeNull();
  });

  it('POST /api/orders/:id/pay tra ve 409 CONFLICT neu don hang da duoc thanh toan roi (double-pay protection)', async () => {
    // Tim don hang da PAID o test truoc
    const paidOrder = await prismaTest.order.findFirst({
      where: { paymentStatus: 'PAID' }
    });
    expect(paidOrder).not.toBeNull();

    // Thu thanh toan lai lan 2
    const res = await request(app)
      .post(`/api/orders/${paidOrder!.id}/pay`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ paymentMethod: 'BANK_TRANSFER' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('POST /api/orders/:id/pay tra ve 401 UNAUTHENTICATED khi goi khong co JWT', async () => {
    const anyOrder = await prismaTest.order.findFirst();
    expect(anyOrder).not.toBeNull();

    const res = await request(app)
      .post(`/api/orders/${anyOrder!.id}/pay`)
      // Khong set Authorization header - gia lap khach hang co gang tu thanh toan
      .send({ paymentMethod: 'CASH' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});
