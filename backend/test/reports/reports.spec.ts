import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app';
import { prismaTest, validateTestEnvironment, truncateAllTables, seededUserIds } from '../helpers/database';
import { seedDatabase } from '../../prisma/seed';
import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env';

describe('Daily Reports & Analytics API (Task 13 - Module M7)', () => {
  let adminToken: string;
  let cashierToken: string;
  let kitchenToken: string;

  beforeAll(async () => {
    validateTestEnvironment();
    await truncateAllTables();
    await seedDatabase(prismaTest);
    const userIds = await seededUserIds();

    adminToken = jwt.sign(
      { sub: String(userIds.admin), username: 'admin', name: 'Admin', role: 'ADMIN' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );

    cashierToken = jwt.sign(
      { sub: String(userIds.cashier), username: 'cashier', name: 'Cashier', role: 'CASHIER' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );

    kitchenToken = jwt.sign(
      { sub: String(userIds.kitchen), username: 'kitchen', name: 'Kitchen', role: 'KITCHEN' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );
  });

  afterAll(async () => {
    await prismaTest.$disconnect();
  });

  describe('RBAC & Auth for GET /api/reports/daily', () => {
    it('rejects unauthenticated request with 401 UNAUTHENTICATED', async () => {
      const res = await request(app).get('/api/reports/daily');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('rejects CASHIER role with 403 FORBIDDEN', async () => {
      const res = await request(app)
        .get('/api/reports/daily')
        .set('Authorization', `Bearer ${cashierToken}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('rejects KITCHEN role with 403 FORBIDDEN', async () => {
      const res = await request(app)
        .get('/api/reports/daily')
        .set('Authorization', `Bearer ${kitchenToken}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('rejects invalid date format with 400 VALIDATION_ERROR', async () => {
      const res = await request(app)
        .get('/api/reports/daily?date=invalid-date')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(400);
    });
  });

  describe('Empty Day Zero-Safe Handling', () => {
    it('returns zero-safe default values when no orders exist on the date', async () => {
      const res = await request(app)
        .get('/api/reports/daily?date=2026-01-01')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.report).toBeDefined();
      expect(res.body.data.report.date).toBe('2026-01-01');
      expect(res.body.data.report.totalOrders).toBe(0);
      expect(res.body.data.report.completedOrders).toBe(0);
      expect(res.body.data.report.cancelledOrders).toBe(0);
      expect(res.body.data.report.totalRevenue).toBe(0);
      expect(res.body.data.report.averageOrderValue).toBe(0);
      expect(res.body.data.report.averagePrepTimeSec).toBe(0);
      expect(res.body.data.report.topSellers).toEqual([]);
      expect(res.body.data.report.paymentBreakdown).toEqual({
        cash: { count: 0, total: 0 },
        bankTransfer: { count: 0, total: 0 },
        other: { count: 0, total: 0 }
      });
    });
  });

  it('counts actual cash on the transaction day without re-counting deposit credit or a linked voucher', async () => {
    const day = '2026-08-21';
    const paidAt = new Date(day + 'T00:00:00+07:00');
    const previous = new Date(paidAt.getTime() - 1);
    const next = new Date('2026-08-22T00:00:00+07:00');
    const customer = await prismaTest.customer.create({ data: { code: 'KH-DRAWER', name: 'Khách thử' } });
    const reservation = await prismaTest.reservation.create({ data: {
      customerId: customer.id, code: 'RS-DRAWER', accessToken: 'test-drawer', scheduledAt: paidAt,
      partySize: 2, contactName: 'Khách thử', contactPhone: '01', depositAmount: 200000
    } });
    const order = await prismaTest.order.create({ data: {
      code: 'HD-DRAWER', totalAmount: 500000, vatAmount: 0, finalAmount: 500000,
      paymentStatus: 'PAID', paymentMethod: 'CASH', paidAt, createdAt: previous
    } });
    await prismaTest.reservationDepositTransaction.createMany({ data: [
      { reservationId: reservation.id, type: 'DEPOSIT', status: 'SUCCESS', amount: 200000, paymentMethod: 'CASH', confirmedAt: previous },
      { reservationId: reservation.id, type: 'APPLY_TO_BILL', status: 'SUCCESS', amount: 200000, orderId: order.id, confirmedAt: paidAt }
    ] });
    const payment = await prismaTest.orderPaymentTransaction.create({ data: {
      orderId: order.id, status: 'SUCCESS', amount: 300000, paymentMethod: 'CASH', confirmedAt: paidAt
    } });
    const account = await prismaTest.financialAccount.findUniqueOrThrow({ where: { code: 'CASH' } });
    const category = await prismaTest.cashFlowCategory.findUniqueOrThrow({ where: { code: 'CUSTOMER_PAYMENT' } });
    const voucher = { accountId: account.id, categoryId: category.id, createdByUserId: (await seededUserIds()).cashier };
    await prismaTest.cashVoucher.create({ data: {
      ...voucher, code: 'PT-DRAWER', direction: 'RECEIPT', amount: 300000, occurredAt: paidAt,
      sourceType: 'ORDER_PAYMENT', sourceTransactionId: payment.id, sourceKey: 'ORDER_PAYMENT:' + payment.id
    } });
    await prismaTest.orderPaymentTransaction.create({ data: {
      orderId: order.id, status: 'PENDING', amount: 500000, paymentMethod: 'CASH'
    } });
    await prismaTest.orderReturn.create({ data: {
      orderId: order.id, returnCode: 'TH-DRAWER', status: 'COMPLETED', totalRefundDue: 50000,
      refundedAmount: 50000, refundMethod: 'CASH', returnedAt: paidAt, completedAt: next
    } });
    const getReport = async (date: string) => {
      const response = await request(app).get('/api/reports/daily?date=' + date)
        .set('Authorization', 'Bearer ' + adminToken).expect(200);
      return response.body.data.report;
    };
    const today = await getReport(day);
    expect(today.paymentBreakdown.cash).toEqual({ count: 1, total: 500000 });
    expect(today.totalRevenue).toBe(500000);
    expect(today.cashDrawer).toEqual({
      orderReceipts: 300000, depositReceipts: 0, totalReceipts: 300000, totalPayments: 0, netCashFlow: 300000
    });
    expect((await getReport('2026-08-20')).cashDrawer).toMatchObject({
      orderReceipts: 0, depositReceipts: 200000, totalReceipts: 200000, netCashFlow: 200000
    });
    expect((await getReport('2026-08-22')).cashDrawer).toMatchObject({
      totalReceipts: 0, totalPayments: 50000, netCashFlow: -50000
    });

    // Same-day cash deposits count once; a bank deposit and an applied credit are not cash.
    await prismaTest.reservationDepositTransaction.createMany({ data: [
      { reservationId: reservation.id, type: 'DEPOSIT', status: 'SUCCESS', amount: 70000, paymentMethod: 'CASH', confirmedAt: paidAt },
      { reservationId: reservation.id, type: 'DEPOSIT', status: 'SUCCESS', amount: 120000, paymentMethod: 'BANK_TRANSFER', confirmedAt: paidAt }
    ] });
    await prismaTest.cashVoucher.create({ data: {
      ...voucher, code: 'PT-OTHER', direction: 'RECEIPT', amount: 10000, occurredAt: paidAt,
      sourceType: 'MANUAL', sourceKey: 'MANUAL:DRAWER'
    } });
    expect((await getReport(day)).cashDrawer).toEqual({
      orderReceipts: 300000, depositReceipts: 70000, totalReceipts: 380000, totalPayments: 0, netCashFlow: 380000
    });
  });

  describe('Timezone Asia/Ho_Chi_Minh & Midnight Straddling', () => {
    const reportDate = '2026-08-15';

    beforeAll(async () => {
      const itemBurger = await prismaTest.menuItem.findFirstOrThrow({ where: { name: { contains: 'Burger' } } });
      const itemDrink = await prismaTest.menuItem.findFirstOrThrow({ where: { name: { contains: 'Pepsi' } } });

      // Order 1: 2026-08-14 23:59:50 VN (10s before midnight) -> Should NOT be in 2026-08-15
      await prismaTest.order.create({
        data: {
          code: 'CRISPY-20260814-0001',
          orderType: 'TAKE_AWAY',
          status: 'COMPLETED',
          totalAmount: 100000,
          vatAmount: 8000,
          finalAmount: 108000,
          paymentStatus: 'PAID',
          paidAt: new Date('2026-08-14T23:59:55+07:00'),
          createdAt: new Date('2026-08-14T23:59:50+07:00'),
          preparingAt: new Date('2026-08-14T23:59:51+07:00'),
          readyAt: new Date('2026-08-14T23:59:54+07:00'),
          completedAt: new Date('2026-08-14T23:59:55+07:00')
        }
      });

      // Order 2: 2026-08-15 00:00:10 VN (10s after midnight) -> IN 2026-08-15 (COMPLETED)
      // Prep time: 180s (3m)
      const order2 = await prismaTest.order.create({
        data: {
          code: 'CRISPY-20260815-0001',
          orderType: 'DINE_IN',
          status: 'COMPLETED',
          totalAmount: 100000,
          vatAmount: 8000,
          finalAmount: 108000,
          paymentMethod: 'CASH',
          paymentStatus: 'PAID',
          paidAt: new Date('2026-08-15T00:05:00+07:00'),
          createdAt: new Date('2026-08-15T00:00:10+07:00'),
          preparingAt: new Date('2026-08-15T00:01:00+07:00'),
          readyAt: new Date('2026-08-15T00:04:00+07:00'), // 180s
          completedAt: new Date('2026-08-15T00:05:00+07:00')
        }
      });
      await prismaTest.orderItem.create({
        data: {
          orderId: order2.id,
          menuItemId: itemBurger.id,
          quantity: 2,
          unitPrice: 50000,
          subtotal: 100000
        }
      });

      // Order 3: 2026-08-15 12:30:00 VN -> IN 2026-08-15 (COMPLETED)
      // Prep time: 240s (4m)
      const order3 = await prismaTest.order.create({
        data: {
          code: 'CRISPY-20260815-0002',
          orderType: 'TAKE_AWAY',
          status: 'COMPLETED',
          totalAmount: 200000,
          vatAmount: 16000,
          finalAmount: 216000,
          paymentMethod: 'BANK_TRANSFER',
          paymentStatus: 'PAID',
          paidAt: new Date('2026-08-15T12:40:00+07:00'),
          createdAt: new Date('2026-08-15T12:30:00+07:00'),
          preparingAt: new Date('2026-08-15T12:31:00+07:00'),
          readyAt: new Date('2026-08-15T12:35:00+07:00'), // 240s
          completedAt: new Date('2026-08-15T12:40:00+07:00')
        }
      });
      await prismaTest.orderItem.createMany({
        data: [
          {
            orderId: order3.id,
            menuItemId: itemBurger.id,
            quantity: 3,
            unitPrice: 50000,
            subtotal: 150000
          },
          {
            orderId: order3.id,
            menuItemId: itemDrink.id,
            quantity: 2,
            unitPrice: 25000,
            subtotal: 50000
          }
        ]
      });

      // Order 4: 2026-08-15 14:00:00 VN -> IN 2026-08-15 (CANCELLED / VOIDED)
      // Must be excluded from revenue and prep time
      const order4 = await prismaTest.order.create({
        data: {
          code: 'CRISPY-20260815-0003',
          orderType: 'DINE_IN',
          status: 'CANCELLED',
          totalAmount: 150000,
          vatAmount: 12000,
          finalAmount: 162000,
          paymentStatus: 'VOIDED',
          voidReason: 'Khách đổi ý hủy đơn',
          createdAt: new Date('2026-08-15T14:00:00+07:00'),
          cancelledAt: new Date('2026-08-15T14:02:00+07:00')
        }
      });
      await prismaTest.orderItem.create({
        data: {
          orderId: order4.id,
          menuItemId: itemBurger.id,
          quantity: 3,
          unitPrice: 50000,
          subtotal: 150000
        }
      });

      // Order 5: 2026-08-15 15:00:00 VN -> IN 2026-08-15 (PENDING)
      // Must be excluded from revenue and prep time
      await prismaTest.order.create({
        data: {
          code: 'CRISPY-20260815-0004',
          orderType: 'DINE_IN',
          status: 'PENDING',
          totalAmount: 50000,
          vatAmount: 4000,
          finalAmount: 54000,
          paymentStatus: 'UNPAID',
          createdAt: new Date('2026-08-15T15:00:00+07:00')
        }
      });

      // An order from the previous service day, paid today and still waiting for the kitchen.
      await prismaTest.order.create({ data: {
        code: 'DAILY-PAID-PENDING', orderType: 'TAKE_AWAY', status: 'PENDING',
        totalAmount: 50000, vatAmount: 4000, finalAmount: 54000,
        paymentStatus: 'PAID', paymentMethod: 'CASH',
        createdAt: new Date('2026-08-14T23:58:00+07:00'), paidAt: new Date('2026-08-15T00:02:00+07:00')
      } });

      // Order 6: 2026-08-16 00:00:05 VN (Next day) -> Should NOT be in 2026-08-15
      await prismaTest.order.create({
        data: {
          code: 'CRISPY-20260816-0001',
          orderType: 'TAKE_AWAY',
          status: 'COMPLETED',
          totalAmount: 300000,
          vatAmount: 24000,
          finalAmount: 324000,
          paymentStatus: 'PAID',
          createdAt: new Date('2026-08-16T00:00:05+07:00'),
          paidAt: new Date('2026-08-16T00:09:00+07:00'),
          completedAt: new Date('2026-08-16T00:10:00+07:00')
        }
      });
    });

    it('separates payment day from order creation and service in Asia/Ho_Chi_Minh', async () => {
      const res = await request(app)
        .get(`/api/reports/daily?date=${reportDate}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const report = res.body.data.report;

      expect(report.date).toBe(reportDate);
      // Total orders created on 2026-08-15: Order 2, Order 3, Order 4, Order 5 = 4 orders
      expect(report.totalOrders).toBe(4);
      // Completed orders: Order 2, Order 3 = 2 orders
      expect(report.completedOrders).toBe(2);
      // Cancelled orders: Order 4 = 1 order
      expect(report.cancelledOrders).toBe(1);

      // Paid invoice values: 108000 + 216000 + 54000 = 378000 VND.
      expect(report.totalRevenue).toBe(378000);

      // Paid Invoice Average: 378000 / 3 = 126000 VND
      expect(report.averageOrderValue).toBe(126000);

      // Average Prep Time: (180 + 240) / 2 = 210 seconds
      expect(report.averagePrepTimeSec).toBe(210);

      // Top Sellers (items on paid invoices):
      // Burger: 2 (order 2) + 3 (order 3) = 5 sold, revenue 250000
      // Drink: 2 (order 3) = 2 sold, revenue 50000
      expect(report.topSellers).toHaveLength(2);
      expect(report.topSellers[0].quantitySold).toBe(5);
      expect(report.topSellers[0].revenue).toBe(250000);
      expect(report.topSellers[1].quantitySold).toBe(2);
      expect(report.topSellers[1].revenue).toBe(50000);

      // Payment Breakdown: Order 2 and the waiting order (CASH 162000), Order 3 (BANK_TRANSFER 216000).
      expect(report.paymentBreakdown).toEqual({
        cash: { count: 2, total: 162000 },
        bankTransfer: { count: 1, total: 216000 },
        other: { count: 0, total: 0 }
      });
    });

    it('defaults to today when date parameter is omitted and returns valid report structure', async () => {
      const res = await request(app)
        .get('/api/reports/daily')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.report).toBeDefined();
      expect(typeof res.body.data.report.date).toBe('string');
      expect(typeof res.body.data.report.totalRevenue).toBe('number');
    });
  });
});
