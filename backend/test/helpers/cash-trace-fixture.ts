import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { prismaTest, validateTestEnvironment } from './database';
export function bearer(user: {
  id: number;
  username: string;
  name: string;
  role: string;
  sessionVersion: number;
}) {
  return 'Bearer ' + jwt.sign({
    sub: String(user.id),
    username: user.username,
    name: user.name,
    role: user.role,
    sessionVersion: user.sessionVersion
  }, env.JWT_SECRET, {
    algorithm: 'HS256',
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn: '1h'
  });
}
export async function createCashTraceFixture(password: string) {
  validateTestEnvironment();
  const start = new Date(Date.now() - 24 * 3600000);
  const admin = await prismaTest.user.create({
    data: {
      username: 'recon-demo',
      role: 'ADMIN',
      name: 'Quản lý đối soát',
      passwordHash: await bcrypt.hash(password, 6)
    }
  });
  const auth = bearer(admin);
  // Explicit fixture timestamp: migration defaults may use the MySQL server's local timezone.
  const cash = await prismaTest.financialAccount.update({
    where: {
      code: 'CASH'
    },
    data: {
      openingAt: start
    }
  });
  const bank = await prismaTest.financialAccount.create({
    data: {
      code: 'BANK-TRACE',
      name: 'Quỹ ngân hàng mẫu',
      type: 'BANK',
      openingAt: start
    }
  });
  await prismaTest.cashbookSetting.update({
    where: {
      id: 1
    },
    data: {
      activatedAt: start,
      activatedByUserId: admin.id
    }
  });
  const customer = await prismaTest.customer.create({
    data: {
      code: 'KH-TRACE',
      name: 'Khách đặt bàn mẫu'
    }
  });
  const reservation = await prismaTest.reservation.create({
    data: {
      code: 'DB-TRACE',
      accessToken: 'trace-reservation-test-only',
      customerId: customer.id,
      scheduledAt: new Date(),
      partySize: 2,
      contactName: customer.name,
      contactPhone: '0900000000',
      depositAmount: 200000,
      depositStatus: 'WAITING_CONFIRMATION',
      status: 'PENDING_DEPOSIT'
    }
  });
  const category = await prismaTest.category.create({
    data: {
      name: 'Món mẫu đối soát'
    }
  });
  const dish = await prismaTest.menuItem.create({
    data: {
      categoryId: category.id,
      name: 'Set gà cho hai người',
      sku: 'TRACE-SET',
      basePrice: 500000,
      trackStock: false
    }
  });
  const table = await prismaTest.diningTable.create({ data: { tableNumber: 61, capacity: 4, qrCodeToken: 'QR-TRACE' } });
  const order = await prismaTest.order.create({
    data: {
      code: 'HD-TRACE-500',
      reservationId: reservation.id,
      tableId: table.id,
      customerId: customer.id,
      createdByUserId: admin.id,
      orderType: 'DINE_IN',
      totalAmount: 500000,
      vatAmount: 0,
      finalAmount: 500000,
      status: 'PENDING',
      paymentStatus: 'UNPAID',
      items: {
        create: {
          menuItemId: dish.id,
          quantity: 1,
          unitPrice: 500000,
          subtotal: 500000
        }
      }
    }
  });
  const post = (path: string, body: object) => request(app).post(path).set('Authorization', auth).send(body);
  function checked(response: request.Response, label: string) {
    if (response.status < 200 || response.status > 299) throw Error(label + ' ' + response.status + ' ' + JSON.stringify(response.body.error ?? {}));
    return response.body.data;
  }
  const shift = checked(await post('/api/cashbook/drawer-shifts', {
    accountId: cash.id,
    openingFloat: 100000,
    requestId: 'cash-trace-fixture-open'
  }), 'open shift');
  checked(await post('/api/reservations/' + reservation.id + '/deposit/confirm', {
    amount: 200000,
    paymentMethod: 'BANK_TRANSFER',
    financialAccountId: bank.id,
    externalReference: 'TRACE-CREDIT-200'
  }), 'confirm deposit');
  checked(await post('/api/reservations/' + reservation.id + '/check-in', { tableId: table.id }), 'check in');
  const expectedQuote = checked(await request(app).get('/api/orders/' + order.id + '/staff-payment-quote').set('Authorization', auth), 'quote');
  checked(await post('/api/orders/' + order.id + '/pay', {
    expectedQuote,
    paymentMethod: 'CASH',
    financialAccountId: cash.id
  }), 'pay order');
  const cashVoucher = await prismaTest.cashVoucher.findFirstOrThrow({
    where: {
      sourceType: 'ORDER_PAYMENT',
      sourceCode: order.code
    }
  });
  const bankVoucher = await prismaTest.cashVoucher.findFirstOrThrow({
    where: {
      sourceType: 'RESERVATION_DEPOSIT',
      sourceCode: reservation.code
    }
  });
  return {
    auth,
    admin,
    order,
    reservation,
    cash,
    bank,
    shiftId: Number(shift.id),
    cashVoucher,
    bankVoucher
  };
}
