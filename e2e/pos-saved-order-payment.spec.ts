import { expect, test } from '@playwright/test';

test('collects a saved ordinary dine-in invoice from the POS floor and admits it to the kitchen', async ({ page, browser, request }, testInfo) => {
  test.setTimeout(90000);
  const login = await request.post('/api/auth/login', { data: { username: 'admin', password: process.env.SEED_ADMIN_PASSWORD ?? 'admin123' } });
  expect(login.ok()).toBe(true);
  const headers = { Authorization: `Bearer ${(await login.json()).data.token}` };
  const createdTable = await request.post('/api/tables', { headers, data: { displayName: `Bàn thu hóa đơn ${Date.now()}` } });
  expect(createdTable.status()).toBe(201);
  const table = (await createdTable.json()).data;
  await page.goto('/');
  const initialStorage = await page.context().storageState();
  const kitchenContext = await browser.newContext({ storageState: initialStorage, viewport: testInfo.project.use.viewport });
  try {
    const kitchen = await kitchenContext.newPage(); await kitchen.goto(page.url());
    await kitchen.getByTestId('demo-btn-kitchen').click();
    await expect(kitchen.getByTestId('kds-screen-title')).toBeVisible();
    await page.getByTestId('demo-btn-cashier').click();
    await page.getByTestId('pos-workspace-floor').click();
    await page.getByTestId(`pos-floor-table-${table.id}`).click();
    await page.getByTestId('pos-menu-search').fill('Pepsi Tươi Mát Lạnh');
    await page.locator('[data-testid^="menu-item-"]').filter({ hasText: 'Pepsi Tươi Mát Lạnh' }).click();
    const mobile = await page.getByTestId('pos-open-mobile-cart').isVisible();
    if (mobile) await page.getByTestId('pos-open-mobile-cart').click();
    await page.getByTestId('btn-open-checkout').click();
    await expect(page.getByTestId('btn-confirm-order')).toHaveText('Tạo đơn và tiếp tục thanh toán');
    const created = page.waitForResponse(response => new URL(response.url()).pathname === '/api/orders' && response.request().method() === 'POST');
    await page.getByTestId('btn-confirm-order').click();
    const response = await created; expect(response.status()).toBe(201);
    const order = (await response.json()).data.order;
    expect(order.reservationId).toBeNull(); expect(order.paymentStatus).toBe('UNPAID');
    await expect(page.getByTestId('pos-created-order-status')).toContainText('Chưa gửi bếp');
    await expect(page.getByTestId('pos-collect-created-order')).toHaveText('Xác nhận thu tiền và gửi bếp');
    const ticket = kitchen.getByTestId(`kds-card-${order.code}`);
    await expect(ticket).toHaveCount(0);
    // Reproduce the reported path: dismiss creation and reopen the saved invoice.
    await page.getByTestId('btn-done-order').click();
    if (mobile) await page.getByTestId('pos-return-to-menu').click();
    await page.getByTestId('pos-workspace-floor').click();
    await page.getByTestId(`pos-floor-table-${table.id}`).click();
    await expect(page.getByTestId('pos-collect-saved-order')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('saved-pos-order-collect.png'), fullPage: true });
    await page.getByTestId('pos-collect-saved-order').click();
    const collect = page.getByTestId('invoice-collect-dinein');
    await expect(collect).toHaveText('Xác nhận thu tiền và gửi bếp');
    const paid = page.waitForResponse(result => new URL(result.url()).pathname === `/api/orders/${order.id}/pay` && result.request().method() === 'POST');
    await collect.click();
    const payment = await paid; expect(payment.ok()).toBe(true);
    expect((await payment.json()).data.order.paymentStatus).toBe('PAID');
    await expect(collect).toHaveCount(0);
    await expect(ticket).toContainText('Đã thanh toán');
    const snapshot = await request.get(`/api/tables/${table.id}`, { headers });
    const view = (await snapshot.json()).data.table;
    expect(view.visitSummary.outstandingAmount).toBe(0);
    expect(view.visitSummary.settledAmount).toBe(order.finalAmount);
    expect(view.orders[0].paymentStatus).toBe('PAID');
    await page.screenshot({ path: testInfo.outputPath('saved-invoice-paid.png'), fullPage: true });
  } finally { await kitchenContext.close(); }
});
