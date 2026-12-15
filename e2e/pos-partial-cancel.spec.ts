import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';

async function signIn(page: Page, role: 'cashier' | 'kitchen' | 'admin') {
  const pending = page.waitForResponse(response => response.url().endsWith('/api/auth/login') && response.request().method() === 'POST');
  await page.getByTestId(`demo-btn-${role}`).click();
  const response = await pending;
  expect(response.status()).toBe(200);
  return (await response.json()).data.token as string;
}

test('POS cancels only part of a line, updates the live KDS, and records the amount cancelled in the report', async ({ browser, request, baseURL }, testInfo) => {
  test.skip(process.env.PLAYWRIGHT_PARTIAL_CANCEL_TEST !== '1', 'Requires a seeded isolated test server');
  test.setTimeout(60_000);
  const dbUrl = new URL(process.env.DATABASE_URL!);
  if (dbUrl.protocol !== 'mysql:' || dbUrl.hostname !== '127.0.0.1' || dbUrl.pathname !== '/crispy_bite_dot_e2e_test') {
    throw new Error('Refusing to create fixtures outside the dedicated local E2E schema');
  }
  const db = new PrismaClient({ datasources: { db: { url: dbUrl.href } } });
  const origin = new URL(baseURL!).origin;
  const contexts = await Promise.all(Array.from({ length: 3 }, () =>
    browser.newContext({ baseURL, viewport: testInfo.project.use.viewport })));
  let guest: Socket | undefined;
  try {
    await Promise.all(contexts.map(context => context.addInitScript(value => {
      if (window.location.origin === value) window.localStorage.setItem('@crispy_bite_custom_server_host', value);
    }, origin)));
    const [pos, kds, admin] = await Promise.all(contexts.map(context => context.newPage()));
    await Promise.all([pos.goto('/'), kds.goto('/'), admin.goto('/')]);
    const [cashierToken, kitchenToken, adminToken] = await Promise.all([signIn(pos, 'cashier'), signIn(kds, 'kitchen'), signIn(admin, 'admin')]);
    const cashier = { Authorization: `Bearer ${cashierToken}` };
    const kitchen = { Authorization: `Bearer ${kitchenToken}` };
    const audit = { Authorization: `Bearer ${adminToken}` };
    await expect(kds.getByTestId('kds-screen-title')).toBeVisible();

    const tag = `E2E-${randomUUID().slice(0, 8)}`;
    const lastTable = await db.diningTable.findFirst({ orderBy: { tableNumber: 'desc' }, select: { tableNumber: true } });
    const table = await db.diningTable.create({ data: { tableNumber: (lastTable?.tableNumber ?? 0) + 1, qrCodeToken: randomUUID() } });
    const category = await db.category.create({ data: { name: tag } });
    const menu = await db.menuItem.create({ data: { categoryId: category.id, sku: tag, name: tag, basePrice: 20_000, trackStock: false } });
    const orderResponse = await request.post('/api/orders', {
      headers: cashier, data: { orderType: 'DINE_IN', tableId: table.id, items: [{ menuItemId: menu.id, quantity: 5 }], idempotencyKey: randomUUID() },
    });
    expect(orderResponse.status(), await orderResponse.text()).toBe(201);
    const { data: { order } } = await orderResponse.json();
    const itemId = order.items[0].id as number;
    const ticket = kds.getByTestId(`kds-card-${order.code}`);
    await expect(ticket).toBeVisible();
    await expect(ticket.getByText('5×', { exact: true })).toBeVisible();
    const blockPath = `/api/orders/${order.id}/items/${itemId}/cancel`;
    const stockBefore = await db.inventoryTransaction.count({ where: { orderId: order.id } });
    expect((await request.post(blockPath, { headers: kitchen, data: { quantity: 1, reason: 'Forbidden test', requestId: randomUUID() } })).status()).toBe(403);

    guest = io(origin, { autoConnect: false, transports: ['websocket'], reconnection: false, forceNew: true });
    let guestDenied = false, guestReceived = false;
    guest.on('error', (error: { code?: string }) => { if (error.code === 'FORBIDDEN') guestDenied = true; });
    guest.on('order:itemsChanged', () => { guestReceived = true; });
    guest.once('connect', () => guest!.emit('join:room', 'restaurant:staff'));
    guest.connect();
    await expect.poll(() => guestDenied).toBe(true);

    await pos.reload();
    await expect(pos.getByTestId('tab-tables')).toBeVisible();
    await pos.getByTestId('tab-tables').click();
    await pos.getByTestId(`table-card-${table.tableNumber}`).click();
    await pos.getByTestId(`partial-cancel-item-${itemId}`).click();
    await pos.getByTestId('partial-cancel-quantity').fill('2');
    const reason = `Khách đổi số lượng ${tag}`;
    await pos.getByTestId('partial-cancel-reason').fill(reason);
    const cancelling = pos.waitForResponse(response => response.url().endsWith(blockPath) && response.request().method() === 'POST');
    await pos.getByTestId('partial-cancel-confirm').click();
    const result = await cancelling;
    expect(result.status(), await result.text()).toBe(200);
    expect((await result.json()).data.items.find((line: { id: number }) => line.id === itemId).quantity).toBe(3);
    await expect(pos.getByTestId('partial-cancel-success')).toBeVisible();
    await expect(ticket.getByText('3×', { exact: true })).toBeVisible();
    await expect(ticket.getByText('5×', { exact: true })).toHaveCount(0);
    expect(guestReceived).toBe(false);

    const replay = await request.post(blockPath, { headers: cashier, data: result.request().postDataJSON() });
    expect(replay.status()).toBe(200);
    expect((await replay.json()).data.items.find((line: { id: number }) => line.id === itemId).quantity).toBe(3);
    expect(await db.orderItemCancellation.count({ where: { orderId: order.id, source: 'ITEM_CANCEL' } })).toBe(1);
    expect(await db.inventoryTransaction.count({ where: { orderId: order.id } })).toBe(stockBefore);
    const auditApi = await request.get('/api/reports/end-of-day', { headers: audit, params: { concern: 'CANCELLED_ITEMS', search: tag } });
    expect(auditApi.status()).toBe(200);
    expect((await auditApi.json()).data.rows).toEqual([
      expect.objectContaining({ source: 'ITEM_CANCEL', orderId: order.id, orderItemId: itemId, quantity: 2, reason }),
    ]);
    await admin.getByTestId('reports-workspace-end-of-day').click();
    await admin.getByTestId('concern-CANCELLED_ITEMS').click();
    await admin.getByTestId('view-HORIZONTAL').click();
    await admin.getByTestId('report-apply').click();
    await expect(admin.getByTestId('report-detail-scroll')).toContainText(reason);
  } finally {
    guest?.disconnect();
    await Promise.all(contexts.map(context => context.close()));
    await db.$disconnect();
  }
});
