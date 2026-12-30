import { expect, test } from '@playwright/test';

for (const entry of ['floor', 'tables'] as const) {
  test(`adds only new dishes to the same visit from ${entry}, then collects the outstanding receipt`, async ({ page, request, browser }, testInfo) => {
    test.setTimeout(90000);
    const adminResponse = await request.post('/api/auth/login', { data: { username: 'admin', password: process.env.SEED_ADMIN_PASSWORD ?? 'admin123' } });
    expect(adminResponse.ok()).toBe(true);
    const adminHeaders = { Authorization: `Bearer ${(await adminResponse.json()).data.token}` };
    const tableResponse = await request.post('/api/tables', { headers: adminHeaders, data: { displayName: `Bàn gọi thêm ${Date.now()}` } });
    expect(tableResponse.status()).toBe(201);
    const table = (await tableResponse.json()).data;
    const menuResponse = await request.get('/api/menu');
    const categories = (await menuResponse.json()).data.categories;
    const dish = categories.flatMap((category: { menuItems: { id: number; name: string }[] }) => category.menuItems)
      .find((item: { name: string }) => item.name === 'Pepsi Tươi Mát Lạnh');
    expect(dish).toBeTruthy();
    const createResponse = await request.post('/api/orders', { headers: adminHeaders, data: {
      orderType: 'DINE_IN', tableId: table.id, items: [{ menuItemId: dish.id, quantity: 1 }]
    } });
    expect(createResponse.status()).toBe(201);
    const root = (await createResponse.json()).data.order;
    expect((await request.post(`/api/orders/${root.id}/pay`, { headers: adminHeaders, data: { paymentMethod: 'CASH' } })).ok()).toBe(true);
    for (const status of (entry === 'tables' ? ['PREPARING', 'READY', 'COMPLETED'] : ['PREPARING'])) {
      expect((await request.patch(`/api/orders/${root.id}/status`, { headers: adminHeaders, data: { status } })).ok()).toBe(true);
    }
    await page.goto('/');
    const initialStorage = await page.context().storageState();
    const kitchenContext = await browser.newContext({ storageState: initialStorage, viewport: testInfo.project.use.viewport });
    try {
      const kitchen = await kitchenContext.newPage(); await kitchen.goto(page.url());
      await kitchen.getByTestId('demo-btn-kitchen').click();
      await expect(kitchen.getByTestId('kds-screen-title')).toBeVisible();
      await page.getByTestId('demo-btn-cashier').click();
      if (entry === 'floor') {
        await page.getByTestId('pos-menu-search').fill(dish.name);
        await page.getByTestId(`menu-item-${dish.id}`).click();
        await page.getByTestId('pos-workspace-floor').click();
        await page.getByTestId(`pos-floor-table-${table.id}`).click();
      } else {
        await page.getByTestId('tab-tables').click();
        await page.getByTestId(`table-card-${table.tableNumber}`).click();
      }
      await expect(page.getByTestId('table-visit-summary')).toContainText('Đã thanh toán');
      await page.getByTestId('table-add-more').click();
      if (entry === 'floor') {
        await expect(page.getByRole('heading', { name: 'Đổi thông tin đơn nháp?' })).toBeVisible();
        await page.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
        await expect(page.getByTestId('table-visit-summary')).toBeVisible();
        await page.getByTestId('table-add-more').click();
        await page.getByRole('button', { name: 'Đổi đơn nháp', exact: true }).click();
      } else {
        await page.getByTestId('pos-menu-search').fill(dish.name);
        await page.getByTestId(`menu-item-${dish.id}`).click();
      }
      const mobile = await page.getByTestId('pos-open-mobile-cart').isVisible();
      if (mobile) await page.getByTestId('pos-open-mobile-cart').click();
      await expect(page.getByTestId('pos-order-context')).toContainText('Gọi thêm');
      await page.getByTestId('btn-open-checkout').click();
      await expect(page.getByTestId('btn-takeaway')).toBeDisabled();
      const createdPromise = page.waitForResponse(response => new URL(response.url()).pathname === '/api/orders' && response.request().method() === 'POST');
      await page.getByTestId('btn-confirm-order').click();
      const createdResponse = await createdPromise; expect(createdResponse.status()).toBe(201);
      expect(createdResponse.request().postDataJSON()).toMatchObject({ parentOrderId: root.id, tableSessionId: root.tableSessionId });
      const child = (await createdResponse.json()).data.order;
      expect(child.items).toHaveLength(1); expect(child.items[0].quantity).toBe(1);
      expect(child.paymentStatus).toBe('UNPAID');
      const ticket = kitchen.getByTestId(`kds-card-${child.code}`);
      await expect(ticket).toContainText('Gọi thêm · chỉ món mới');
      await expect(ticket).toContainText(dish.name);
      if (entry === 'tables') await expect(kitchen.getByTestId(`kds-card-${root.code}`)).toHaveCount(0);
      await page.getByTestId('btn-done-order').click();
      await page.getByTestId('tab-tables').click();
      await page.getByTestId(`table-card-${table.tableNumber}`).click();
      await expect(page.getByTestId('table-visit-summary')).toContainText('2 đơn');
      const outstanding = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(child.finalAmount);
      await expect(page.getByTestId('table-visit-outstanding')).toContainText(outstanding);
      await expect(page.getByText('Tạo đơn thành công! 🎉', { exact: true })).toBeHidden();
      const modalBounds = await page.getByTestId('table-detail-modal').boundingBox();
      const badgeBounds = await page.getByTestId('table-order-workflow-status').boundingBox();
      expect(badgeBounds!.x + badgeBounds!.width).toBeLessThanOrEqual(modalBounds!.x + modalBounds!.width);
      await page.screenshot({ path: testInfo.outputPath(`table-addons-${entry}.png`), fullPage: true });
      const paymentResponse = page.waitForResponse(response => new URL(response.url()).pathname === `/api/orders/${child.id}/pay` && response.request().method() === 'POST');
      await page.getByTestId('btn-confirm-pay').click();
      expect((await paymentResponse).ok()).toBe(true);
      await expect(page.getByTestId('table-visit-outstanding')).toHaveText('Còn phải thu: ' + new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(0));
      const after = await request.get(`/api/tables/${table.id}`, { headers: adminHeaders });
      const visit = (await after.json()).data.table;
      expect(visit.visitSummary.outstandingAmount).toBe(0);
      expect(visit.visitSummary.settledAmount).toBe(root.finalAmount + child.finalAmount);
      expect(visit.orders.some((order: { id: number }) => order.id === child.id)).toBe(true);
    } finally { await kitchenContext.close(); }
  });
}
