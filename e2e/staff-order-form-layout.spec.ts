import { expect, test, type Locator, type Page } from '@playwright/test';

const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };

async function openStaff(page: Page, role: 'cashier' | 'kitchen' | 'admin', customTables = false) {
  page.setDefaultTimeout(6000);
  await page.routeWebSocket('**/socket.io/**', socket => socket.close());
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === '/api/auth/login') return route.fulfill({ headers, json: { data: {
      token: 'layout-test-fixture-only', user: { id: 42, username: role, role: role.toUpperCase(), name: 'Kiểm thử bố cục' }
    } } });
    if (request.method() !== 'GET') return route.abort();
    if (path.endsWith('/assignees')) return route.fulfill({ headers, json: { data: { assignees: [], safeDefaultEmployeeId: null } } });
    if (path === '/api/tables') return customTables ? route.fallback() : route.fulfill({ headers, json: { data: { tables: [] } } });
    if (path === '/api/menu') return route.fulfill({ headers, json: { data: { categories: [{ id: 99, name: 'Gà rán mẫu', menuItems: [{
      id: 101, name: 'Gà Rán Giòn Cay (3 Miếng)', sku: 'LAYOUT-DEMO', basePrice: 49000, isAvailable: true, modifierGroups: [{ id: 3, name: 'Xốt ăn kèm', isRequired: false, minSelect: 0, maxSelect: 1, options: [{ id: 4, name: 'Xốt mẫu', priceDelta: 0 }] }]
    }] }] } } });
    return route.fulfill({ headers, json: { data: [] } });
  });
  await page.goto('/local-preview');
  await page.getByTestId(`demo-btn-${role}`).click();
  await expect(page.getByTestId('workspace-active-screen')).toBeVisible();
}

async function assertReachable(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await expect(control).toBeVisible();
  await expect.poll(() => control.evaluate(el => {
    const { x, y, right, bottom, width, height } = el.getBoundingClientRect();
    return x >= -1 && y >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1 &&
      el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
}

for (const viewport of [{ width: 320, height: 440 }, { width: 393, height: 620 }]) {
  test(`kitchen waste form is usable at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openStaff(page, 'kitchen');
    await page.getByRole('button', { name: 'Báo hao hụt', exact: true }).click();
    const close = page.getByRole('button', { name: 'Đóng', exact: true });
    await assertReachable(close);
    const note = page.getByLabel('Ghi chú thêm (tùy chọn)');
    await assertReachable(note);
    await note.fill('Kiểm thử ghi chú dài: bao bì bị rách trước khi tới quầy và cần kiểm tra lại lô hàng.');
    const submit = page.getByTestId('btn-confirm-submit-waste');
    await assertReachable(submit);
    await expect(note).toHaveValue(/bao bì bị rách/);
    await page.getByRole('button', { name: 'Hủy bỏ', exact: true }).click();
    await expect(submit).toBeHidden();
  });

  test(`POS modifier and checkout forms are usable at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openStaff(page, 'cashier');
    await page.getByTestId('pos-menu-search').fill('ga ran gion cay');
    await page.locator('[data-testid^="menu-item-"]').filter({ hasText: 'Gà Rán Giòn Cay (3 Miếng)' }).click();
    const add = page.getByTestId('btn-modal-add-to-cart');
    await assertReachable(add);
    const initialQuantity = page.getByTestId('modifier-quantity');
    await initialQuantity.click();
    await initialQuantity.fill('12');
    await expect(initialQuantity).toHaveValue('12');
    await add.click();
    const quantity = page.getByTestId('pos-quantity-0');
    const openCart = page.getByTestId('pos-open-mobile-cart');
    await expect(add).toBeHidden();
    await openCart.click();
    await expect(quantity).toHaveValue('12');
    await quantity.fill('15');
    await quantity.press('Tab');
    await expect(quantity).toHaveValue('15');
    await expect(page.getByText('15 món đã chọn', { exact: true })).toBeVisible();
    const checkout = page.getByTestId('btn-open-checkout');
    await assertReachable(checkout);
    if (viewport.width === 320) {
      // A shorter visual viewport simulates part of the space occupied by a keyboard.
      await page.setViewportSize({ width: viewport.width, height: 360 });
      await assertReachable(page.getByTestId('pos-cart-total'));
      await assertReachable(checkout);
      await page.setViewportSize(viewport);
    }
    await checkout.click();
    await expect(page.getByText(/15 món · 793[.,]800/)).toBeVisible();
    const address = page.getByLabel('Địa chỉ giao hàng', { exact: true });
    await page.getByTestId('btn-delivery').click();
    await assertReachable(address);
    await address.fill('123 Đường dài dùng kiểm thử');
    await expect(address).toHaveValue('123 Đường dài dùng kiểm thử');
  });
  test(`table child dialogs replace the parent and remain usable at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route('**/api/tables', route => route.fulfill({ headers, json: { data: { tables: [
      { id: 9101, tableNumber: 941, displayName: 'Bàn 941', status: 'OCCUPIED', capacity: 4,
        orders: [{ id: 9201, code: 'LAYOUT-VERY-LONG-ORDER-REFERENCE', status: 'PENDING', orderType: 'DINE_IN',
          paymentStatus: 'UNPAID', totalAmount: 129000, finalAmount: 129000, createdAt: new Date().toISOString(), items: [{
            id: 9301, menuItemId: 9401, quantity: 3, unitPrice: 43000, subtotal: 129000, menuItem: { id: 9401, name: 'Gà giòn mẫu' }
          }] }] },
      ...Array.from({ length: 20 }, (_, i) => ({ id: 9500 + i, tableNumber: 942 + i, status: 'AVAILABLE', capacity: 4, orders: [] }))
    ] } } }));
    await openStaff(page, 'admin', true);
    await page.getByTestId('tab-tables').click();
    await page.getByTestId('table-card-941').click();
    const detail = page.getByTestId('table-detail-modal');
    await page.getByTestId('btn-open-void-modal').click();
    await expect(detail).toBeHidden();
    const reason = page.getByTestId('input-void-reason');
    await assertReachable(reason);
    await reason.fill('Kiểm thử bố cục, không thực hiện hủy đơn');
    await assertReachable(page.getByTestId('btn-confirm-void'));
    await page.getByRole('button', { name: 'Giữ đơn', exact: true }).click();
    await expect(detail).toBeVisible();
    await page.getByTestId('btn-open-transfer-modal').click();
    await expect(detail).toBeHidden();
    const target = page.getByTestId('target-table-961');
    await assertReachable(target);
    await target.click();
    await assertReachable(page.getByTestId('btn-confirm-transfer-submit'));
  });
}
