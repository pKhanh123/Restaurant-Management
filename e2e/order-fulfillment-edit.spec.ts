import { expect, test } from '@playwright/test';

test('edits an existing order and synchronizes other cashier and kitchen screens', async ({ page, browser }, testInfo) => {
  test.setTimeout(70000);
  await page.goto('/');
  const initialStorage = await page.context().storageState();
  const observerContext = await browser.newContext({ storageState: initialStorage });
  const kitchenContext = await browser.newContext({ storageState: initialStorage });
  try {
    const observer = await observerContext.newPage();
    const kitchen = await kitchenContext.newPage();
    await Promise.all([observer.goto('/'), kitchen.goto('/')]);
    await Promise.all([
      page.getByTestId('demo-btn-cashier').click(), observer.getByTestId('demo-btn-cashier').click(),
      kitchen.getByTestId('demo-btn-kitchen').click()
    ]);
    await Promise.all([
      page.getByTestId('pos-workspace-floor').click(), observer.getByTestId('pos-workspace-floor').click(),
      expect(kitchen.getByTestId('kds-screen-title')).toBeVisible()
    ]);

    const free = page.locator('[data-testid^="pos-floor-table-"]').filter({ hasText: 'Trống' });
    await expect(free.last()).toBeVisible();
    const count = await free.count();
    expect(count).toBeGreaterThan(1);
    const source = (await free.last().getAttribute('data-testid'))!;
    const target = (await free.nth(count - 2).getAttribute('data-testid'))!;
    const targetId = target.replace('pos-floor-table-', '');
    await page.getByTestId(source).click();
    await page.getByTestId('pos-menu-search').fill('Pepsi Tươi Mát Lạnh');
    await page.locator('[data-testid^="menu-item-"]').filter({ hasText: 'Pepsi Tươi Mát Lạnh' }).click();
    await page.getByTestId('btn-open-checkout').click();
    const created = page.waitForResponse(r => new URL(r.url()).pathname === '/api/orders' && r.request().method() === 'POST');
    await page.getByTestId('btn-confirm-order').click();
    const original = await created;
    expect(original.status()).toBe(201);
    const { id, code } = (await original.json()).data.order;
    await page.getByTestId('pos-open-created-order').click();
    await expect(observer.getByTestId(source)).toContainText('Đang phục vụ');
    const ticket = kitchen.getByTestId(`kds-card-${code}`);
    await expect(ticket).toHaveCount(0);

    const editor = page.getByTestId('order-fulfillment-editor');
    const edit = page.getByTestId('pos-edit-order-fulfillment');
    const save = async () => {
      const response = page.waitForResponse(r => r.request().method() === 'PATCH' && new URL(r.url()).pathname === `/api/orders/${id}/fulfillment`);
      await page.getByTestId('save-order-fulfillment').click();
      const saved = await response;
      expect(saved.status(), await saved.text()).toBe(200);
      await expect(editor).toBeHidden();
    };
    await edit.click();
    await editor.getByTestId(`order-fulfillment-table-${targetId}`).click();
    await save();
    await expect(observer.getByTestId(source)).toContainText('Trống');
    await expect(observer.getByTestId(target)).toContainText('Đang phục vụ');

    await observer.getByTestId('pos-workspace-delivery').click();
    const deliveryRow = observer.getByTestId(`pos-delivery-order-${id}`);
    await edit.click();
    await editor.getByRole('radio', { name: 'Giao hàng', exact: true }).click();
    await editor.getByRole('textbox', { name: 'Địa chỉ giao hàng', exact: true }).fill('Địa chỉ nhận mẫu 22');
    await editor.getByRole('radiogroup', { name: 'Chọn đối tác giao hàng' }).getByRole('radio').first().click();
    await editor.getByRole('textbox', { name: 'Phí giao hàng', exact: true }).fill('5000');
    for (const toast of await page.getByRole('button', { name: 'Đóng thông báo' }).all()) {
      if (await toast.isVisible()) await toast.click();
    }
    await page.screenshot({ path: testInfo.outputPath('edit-delivery.png'), animations: 'disabled' });
    await save();
    await expect(deliveryRow).toContainText(code);
    await expect(ticket).toContainText('Giao hàng');

    await edit.click();
    await editor.getByRole('radio', { name: 'Mang đi', exact: true }).click();
    await save();
    await expect(deliveryRow).toHaveCount(0);
    await expect(ticket).toHaveCount(0);
    await expect(page.getByText('Mang đi', { exact: true })).toBeVisible();

    await observer.getByTestId('tab-orders').click();
    await observer.getByText(code, { exact: true }).click();
    await expect(observer.getByTestId('invoice-edit-order-fulfillment')).toBeVisible();
    await observer.getByTestId('invoice-edit-order-fulfillment').click();
    const invoiceEditor = observer.getByTestId('order-fulfillment-editor');
    await expect(invoiceEditor.getByRole('radio', { name: 'Mang đi', exact: true })).toBeChecked();
    await invoiceEditor.getByRole('radio', { name: 'Giao hàng', exact: true }).click();
    await invoiceEditor.getByRole('textbox', { name: 'Địa chỉ giao hàng', exact: true }).fill('Địa chỉ nhận mẫu 23');
    await invoiceEditor.getByRole('radiogroup', { name: 'Chọn đối tác giao hàng' }).getByRole('radio').first().click();
    await observer.getByTestId('save-order-fulfillment').click();
    await expect(invoiceEditor).toBeHidden();
    const collect = observer.getByTestId('invoice-collect-delivery');
    await expect(collect).toBeEnabled();
    const paidResponse = observer.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/orders/${id}/pay`);
    await collect.click();
    expect((await paidResponse).status()).toBe(200);
    await expect(ticket).toContainText('Đã thanh toán');
  } finally {
    await Promise.all([observerContext.close(), kitchenContext.close()]);
  }
});
