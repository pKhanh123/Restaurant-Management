import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, type APIRequestContext } from '@playwright/test';
import { extendedTarget } from './extended-target';

export const reportFixtureName = 'Gà sốt tỏi (món mẫu báo cáo)';

const day = (date: Date) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(date);

export async function prepareReportWorkbook(request: APIRequestContext, baseURL?: string) {
  const target = extendedTarget(baseURL);
  if (!target) throw new Error('The report fixture requires the verified extended browser database.');
  const db = new PrismaClient({ datasources: { db: { url: target.db.href } } });
  const nonce = randomUUID();
  const auth = async (username: 'admin' | 'cashier' | 'kitchen', password: string) => {
    const result = await request.post('/api/auth/login', { data: { username, password } });
    expect(result.status(), 'Report fixture login ' + username).toBe(200);
    return { Authorization: 'Bearer ' + (await result.json()).data.token };
  };
  try {
    const [cashier, kitchen, admin] = await Promise.all([
      auth('cashier', process.env.SEED_CASHIER_PASSWORD ?? 'cashier123'),
      auth('kitchen', process.env.SEED_KITCHEN_PASSWORD ?? 'kitchen123'),
      auth('admin', process.env.SEED_ADMIN_PASSWORD ?? 'admin123')
    ]);
    const menu = await db.menuItem.create({
      data: {
        sku: 'REPORT-' + nonce, name: reportFixtureName, basePrice: 20_000, trackStock: false,
        category: { create: { name: 'Nhóm món mẫu báo cáo ' + nonce } }
      }
    });
    const creation = await request.post('/api/orders', { headers: cashier, data: {
      orderType: 'TAKE_AWAY', idempotencyKey: nonce, items: [{ menuItemId: menu.id, quantity: 5 }]
    } });
    expect(creation.status(), await creation.text()).toBe(201);
    const { data: { order } } = await creation.json();
    const cancel = await request.post(`/api/orders/${order.id}/items/${order.items[0].id}/cancel`, {
      headers: cashier, data: { quantity: 2, reason: 'Dữ liệu mẫu báo cáo: giảm hai phần', requestId: randomUUID() }
    });
    expect(cancel.status(), await cancel.text()).toBe(200);
    const pay = await request.post(`/api/orders/${order.id}/pay`, {
      headers: cashier, data: { paymentMethod: 'CASH' }
    });
    expect(pay.status(), await pay.text()).toBe(200);
    for (const status of ['PREPARING', 'READY', 'COMPLETED']) {
      const change = await request.patch(`/api/orders/${order.id}/status`, { headers: kitchen, data: { status } });
      expect(change.status(), await change.text()).toBe(200);
    }

    // A standalone synthetic account keeps the result independent of account-lock tests.
    const seedCashier = await db.user.findUniqueOrThrow({ where: { username: 'cashier' }, select: { passwordHash: true } });
    const account = await db.user.create({
      data: { username: 'report-' + nonce, name: 'Tài khoản mẫu Nhật ký', role: 'CASHIER', passwordHash: seedCashier.passwordHash }
    });
    for (const locked of [true, false]) {
      const response = await request.patch(`/api/auth/accounts/${account.id}/lock`, { headers: admin, data: { locked } });
      expect(response.status(), await response.text()).toBe(200);
    }
    const [saved, cancelled, audit] = await Promise.all([
      db.order.findUniqueOrThrow({ where: { id: order.id } }),
      db.orderItemCancellation.findFirstOrThrow({ where: { orderId: order.id, source: 'ITEM_CANCEL' } }),
      db.auditLog.findMany({ where: { targetType: 'User', targetId: account.id } })
    ]);
    expect(Number(saved.finalAmount)).toBe(64_800);
    expect(cancelled.quantity).toBe(2);
    expect(saved.paidAt).not.toBeNull();
    expect(saved.completedAt).not.toBeNull();
    const locked = audit.find(row => row.action === 'USER_LOCKED');
    const reopened = audit.find(row => row.action === 'USER_UNLOCKED');
    if (!locked || !reopened || !saved.paidAt || !saved.completedAt) throw new Error('Report fixture is incomplete.');

    return {
      code: saved.code,
      date: {
        SALES: day(saved.paidAt), CASHFLOW: day(saved.paidAt), GOODS: day(saved.completedAt),
        CANCELLED_ITEMS: day(cancelled.cancelledAt), SUMMARY: day(saved.paidAt)
      } as Record<string, string>,
      locked: locked.id, reopened: reopened.id
    };
  } finally {
    await db.$disconnect();
  }
}
