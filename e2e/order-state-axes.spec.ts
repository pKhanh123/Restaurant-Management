import { extendedTarget } from './fixtures/extended-target';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, role: 'cashier' | 'kitchen' | 'admin') {
  const response = page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST');
  await page.getByTestId(`demo-btn-${role}`).click();
  const result = await response;
  expect(result.status()).toBe(200);
  return (await result.json()).data.token as string;
}
function auth(token: string) { return { Authorization: `Bearer ${token}` }; }
test('default prepay and manager-approved pay later preserve separate payment and service states', async ({ browser, request, baseURL }, testInfo) => {
  const extended = extendedTarget(baseURL);
  test.skip(!extended && process.env.PLAYWRIGHT_ORDER_FSM_TEST !== '1', 'Requires isolated order-state E2E DB');
  test.setTimeout(90_000);
  const dbUrl = extended?.db ?? new URL(process.env.DATABASE_URL!);
  if (!extended && (dbUrl.protocol !== 'mysql:' || dbUrl.hostname !== '127.0.0.1' || dbUrl.pathname !== (process.env.PLAYWRIGHT_UI_A_TEST === '1' ? '/crispy_bite_dot_ui_a_browser_test' : process.env.PLAYWRIGHT_INTEGRATION_TEST === '1' ? '/crispy_bite_dot_integration_browser_test' : '/crispy_bite_dot_fsm_browser_test'))) {
    throw new Error('Refusing fixtures outside the dedicated FSM browser database');
  }
  const db = new PrismaClient({ datasources: { db: { url: dbUrl.href } } });
  const origin = new URL(baseURL!).origin;
  const contexts = await Promise.all(Array.from({ length: 3 }, () =>
    browser.newContext({ baseURL, viewport: testInfo.project.use.viewport })));
  try {
    await Promise.all(contexts.map(c => c.addInitScript(url => {
      if (location.origin === url) localStorage.setItem('@crispy_bite_custom_server_host', url);
    }, origin)));
    const [pos, kds, admin] = await Promise.all(contexts.map(c => c.newPage()));
    await Promise.all([pos.goto('/'), kds.goto('/'), admin.goto('/')]);
    const [cashier, kitchen, manager] = await Promise.all([login(pos, 'cashier'), login(kds, 'kitchen'), login(admin, 'admin')]);
    await expect(kds.getByTestId('kds-screen-title')).toBeVisible();
    const tag = `FSM-${randomUUID().slice(0, 8)}`;
    const n = (await db.diningTable.findFirst({ orderBy: { tableNumber: 'desc' }, select: { tableNumber: true } }))?.tableNumber ?? 0;
    const tables = [];
    for (let i = 1; i <= 2; i++) tables.push(await db.diningTable.create({
      data: { tableNumber: n + i, qrCodeToken: randomUUID() },
    }));
    const category = await db.category.create({ data: { name: `Kiểm thử trạng thái đơn (${tag.slice(-8)})` } });
    const dish = await db.menuItem.create({
      data: { categoryId: category.id, sku: tag, name: 'Món mẫu kiểm tra phục vụ', basePrice: 20_000, trackStock: false },
    });
    const make = async (tableId: number) => {
      const r = await request.post('/api/orders', { headers: auth(cashier),
        data: { orderType: 'DINE_IN', tableId, items: [{ menuItemId: dish.id, quantity: 2 }], idempotencyKey: randomUUID() } });
      expect(r.status(), await r.text()).toBe(201);
      return (await r.json()).data.order as { id: number; code: string };
    };
    const pay = async (id: number) => {
      const r = await request.post(`/api/orders/${id}/pay`, { headers: auth(cashier), data: { paymentMethod: 'CASH' } });
      expect(r.status(), await r.text()).toBe(200);
      return (await r.json()).data.order;
    };
    const serve = async (id: number) => {
      for (const status of ['PREPARING', 'READY', 'COMPLETED']) {
        const r = await request.patch(`/api/orders/${id}/status`, { headers: auth(kitchen), data: { status } });
        expect(r.status(), await r.text()).toBe(200);
      }
      return db.order.findUniqueOrThrow({ where: { id } });
    };
    const report = async (concern: string, search: string) => {
      const r = await request.get('/api/reports/end-of-day', { headers: auth(manager), params: { concern, search } });
      expect(r.status(), await r.text()).toBe(200);
      return (await r.json()).data.rows;
    };

    const paidFirst = await make(tables[0].id);
    const ticket = kds.getByTestId(`kds-card-${paidFirst.code}`);
    await expect(ticket).toHaveCount(0);
    const earlyCook = await request.patch('/api/orders/' + paidFirst.id + '/status', {
      headers: auth(kitchen), data: { status: 'PREPARING' },
    });
    expect(earlyCook.status()).toBe(409);
    expect((await db.order.findUniqueOrThrow({ where: { id: paidFirst.id } })).status).toBe('PENDING');
    const paid = await pay(paidFirst.id);
    expect(paid).toMatchObject({ status: 'PENDING', paymentStatus: 'PAID', completedAt: null });
    expect((await db.diningTable.findUniqueOrThrow({ where: { id: tables[0].id } })).status).toBe('OCCUPIED');
    await expect(ticket).toBeVisible();
    await expect(ticket).toContainText('Đã thanh toán');
    expect(await report('SALES', paidFirst.code)).toEqual([expect.objectContaining({ recordType: 'INVOICE', orderId: paidFirst.id })]);
    expect(await report('GOODS', paidFirst.code)).toEqual([]);
    expect(await serve(paidFirst.id)).toMatchObject({ status: 'COMPLETED', paymentStatus: 'PAID' });
    const active = await request.get('/api/orders', { headers: auth(kitchen), params: { status: 'PENDING,PREPARING,READY' } });
    expect(active.status()).toBe(200);
    expect((await active.json()).data.some((row: { id: number }) => row.id === paidFirst.id)).toBe(false);
    expect((await db.diningTable.findUniqueOrThrow({ where: { id: tables[0].id } })).status).toBe('OCCUPIED');

    const servedFirst = await make(tables[1].id);
    const exceptionTicket = kds.getByTestId('kds-card-' + servedFirst.code);
    const approval = '/api/orders/' + servedFirst.id + '/pay-later';
    await expect(exceptionTicket).toHaveCount(0);
    const rejected = await request.post(approval, {
      headers: auth(cashier), data: { reason: 'Kiểm thử quyền duyệt trả sau' },
    });
    expect(rejected.status()).toBe(403);
    await admin.getByTestId('tab-tables').click();
    await admin.getByTestId('table-card-' + tables[1].tableNumber).click();
    const review = admin.getByTestId('table-detail-modal');
    await review.getByTestId('open-pay-later').click();
    const approvalButton = review.getByTestId('confirm-pay-later');
    await expect(approvalButton).toBeDisabled();
    const reason = 'Quản lý duyệt ngoại lệ cho khách tại bàn';
    await review.getByTestId('pay-later-reason').fill(reason);
    const approving = admin.waitForResponse(r => r.url().endsWith(approval) && r.request().method() === 'POST');
    await approvalButton.click();
    const approved = await approving;
    expect(approved.status(), await approved.text()).toBe(200);
    expect(await db.auditLog.findFirst({ where: { targetType: 'Order', targetId: servedFirst.id, action: 'ORDER_PAY_LATER_AUTHORIZED' } }))
      .toMatchObject({ metadata: expect.objectContaining({ reason }) });
    expect(await db.order.findUniqueOrThrow({ where: { id: servedFirst.id } }))
      .toMatchObject({ payLaterAuthorized: true, paymentStatus: 'UNPAID', paidAt: null });
    await expect(exceptionTicket).toBeVisible();
    const served = await serve(servedFirst.id);
    expect(served).toMatchObject({ status: 'COMPLETED', paymentStatus: 'UNPAID' });
    expect((await db.diningTable.findUniqueOrThrow({ where: { id: tables[1].id } })).status).toBe('OCCUPIED');
    expect(await report('SALES', servedFirst.code)).toEqual([]);
    expect(await report('GOODS', servedFirst.code)).toEqual(expect.arrayContaining([
      expect.objectContaining({ recordType: 'SALE_ITEM', orderId: servedFirst.id, quantity: 2 }),
    ]));
    await pos.getByTestId('tab-tables').click();
    await pos.getByTestId(`table-card-${tables[1].tableNumber}`).click();
    await expect(pos.getByTestId('table-detail-modal')).toContainText('Chưa thanh toán');
    await expect(pos.getByTestId('btn-confirm-pay')).toBeVisible();
    const finallyPaid = await pay(servedFirst.id);
    expect(finallyPaid).toMatchObject({ status: 'COMPLETED', paymentStatus: 'PAID', completedAt: served.completedAt!.toISOString() });
    expect((await db.diningTable.findUniqueOrThrow({ where: { id: tables[1].id } })).status).toBe('OCCUPIED');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await db.$disconnect();
  }
});
