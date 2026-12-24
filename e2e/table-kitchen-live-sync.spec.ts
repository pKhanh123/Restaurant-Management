import { extendedTarget } from './fixtures/extended-target';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, role: 'cashier' | 'kitchen') {
  await page.goto('/local-preview');
  const auth = page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST');
  await page.getByTestId(`demo-btn-${role}`).click();
  const response = await auth;
  expect(response.ok()).toBe(true);
  return (await response.json()).data.token as string;
}

test('a cashier watching a table and the kitchen see the same dish and changes without manual refresh', async ({ browser, request, baseURL }, testInfo) => {
  const extended = extendedTarget(baseURL);
  test.skip(!extended && (process.env.PLAYWRIGHT_UI_SYNC_TEST !== '1' || new URL(baseURL!).origin !== 'http://127.0.0.1:4019'),
    'Explicit isolated order sync Playwright server required');
  test.setTimeout(90000);
  const url = extended?.db ?? new URL(process.env.DATABASE_URL!);
  if (!extended && (url.hostname !== '127.0.0.1' || url.protocol !== 'mysql:' || url.pathname !== '/crispy_bite_dot_ui_a_browser_test'))
    throw Error('Wrong fixture database');
  const db = new PrismaClient({ datasources: { db: { url: url.href } } });
  const contexts = await Promise.all(Array.from({ length: 2 }, () =>
    browser.newContext({ baseURL, storageState: testInfo.project.use.storageState, viewport: testInfo.project.use.viewport })));
  try {
    const [floor, kds] = await Promise.all(contexts.map(c => c.newPage()));
    const tag = randomUUID().slice(0, 8);
    const name = `Gà tỏi thử đồng bộ ${tag}`;
    const preparationNote = 'Thêm riêng tương ớt';
    const cat = await db.category.create({ data: { name: `Ca đồng bộ ${tag}` } });
    const item = await db.menuItem.create({ data: {
      categoryId: cat.id, sku: `SYNC-${tag}`, name, basePrice: 20000, trackStock: false
    } });
    const max=(await db.diningTable.aggregate({ _max: { tableNumber: true } }))._max.tableNumber ?? 0;
    const table = await db.diningTable.create({ data: { tableNumber: max + 1, qrCodeToken: randomUUID(), capacity: 4 } });
    // A second cashier writes over REST while the floor and KDS are already subscribed.
    const [floorToken, kdsToken] = await Promise.all([signIn(floor, 'cashier'), signIn(kds, 'kitchen')]);
    await expect(kds.getByText('Đã đồng bộ', { exact: true })).toBeVisible();
    await floor.getByTestId('tab-tables').click();
    const card = floor.getByTestId(`table-card-${table.tableNumber}`);
    await expect(card).toBeVisible();
    await card.click();
    const detail = floor.getByTestId('table-detail-modal');
    await expect(detail).toBeVisible();
    const auth = { Authorization: `Bearer ${floorToken}` };
    const kitchen = { Authorization: `Bearer ${kdsToken}` };
    const create = await request.post('/api/orders', { headers: auth, data: {
      orderType: 'DINE_IN', tableId: table.id, idempotencyKey: randomUUID(), items: [{ menuItemId: item.id, quantity: 5, notes: preparationNote }]
    } });
    expect(create.status(), await create.text()).toBe(201);
    const { data: { order } } = await create.json();
    const ticket = kds.getByTestId(`kds-card-${order.code}`);
    await expect(ticket).toHaveCount(0);
    await expect(detail).toContainText(preparationNote);
    await expect(detail).toContainText(order.code);
    await expect(detail).toContainText(`5 × ${name}`);
    const partial = await request.post(`/api/orders/${order.id}/items/${order.items[0].id}/cancel`, {
      headers: auth, data: { quantity: 2, reason: 'Khách giảm số lượng', requestId: randomUUID() },
    });
    expect(partial.status(), await partial.text()).toBe(200);
    await expect(detail).toContainText(`3 × ${name}`);
    await expect(ticket).toHaveCount(0);
    const pay=await request.post(`/api/orders/${order.id}/pay`, { headers: auth, data: { paymentMethod: 'CASH' } });
    expect(pay.status(), await pay.text()).toBe(200);
    await expect(ticket).toContainText('Đã thanh toán');
    await expect(ticket).toContainText(name);
    await expect(ticket).toContainText(preparationNote);
    await expect(ticket).toContainText(/3\s*[x\u00d7]/);
    await expect(card).toContainText('1 đơn đã thanh toán');
    await expect(card).not.toContainText('đơn chưa thanh toán');
    await expect(card).toContainText('1 đơn chưa phục vụ');
    await expect(detail.getByTestId('table-order-workflow-status')).toContainText('Chờ bếp');
    const started=await request.patch(`/api/orders/${order.id}/status`, {headers:kitchen,data:{ status:'PREPARING' }});
    expect(started.status()).toBe(200);
    await expect(detail.getByTestId('table-order-workflow-status')).toContainText('Đang chế biến');
    for (const status of ['READY', 'COMPLETED']) {
      expect((await request.patch(`/api/orders/${order.id}/status`, { headers: kitchen, data: { status } })).status()).toBe(200);
    }
    await expect(detail).toContainText('Đang dùng bữa');
    await detail.getByRole('button', { name: 'Trả bàn', exact: true }).click();
    await expect(detail.getByRole('button', { name: 'Đánh dấu đã dọn' })).toBeVisible();
    await detail.getByRole('button', { name: 'Đánh dấu đã dọn' }).click();
    await expect(detail).toContainText('Sẵn sàng');
  } finally {
    await Promise.all(contexts.map(c=>c.close()));
    await db.$disconnect();
  }
});
