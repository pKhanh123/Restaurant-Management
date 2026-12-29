import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('demo-btn-cashier').click();
  await expect(page.getByTestId('pos-workspace-menu')).toBeVisible();
});

test('keeps the table, items, voucher and newly linked customer when switching POS tabs', async ({ page, request }) => {
  const adminLogin = await request.post('/api/auth/login', {
    data: { username: 'admin', password: process.env.SEED_ADMIN_PASSWORD ?? 'admin123' }
  });
  expect(adminLogin.ok()).toBe(true);
  const { token } = (await adminLogin.json()).data;
  const now = Date.now();
  const voucherCode = `E2E-POS-${now}`;
  const voucher = await request.post('/api/vouchers', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      code: voucherCode, title: 'Voucher thử POS', discountType: 'FIXED_AMOUNT', discountValue: 1000,
      startDate: new Date(now - 60_000).toISOString(), endDate: new Date(now + 86_400_000).toISOString()
    }
  });
  expect(voucher.status()).toBe(201);

  await page.getByTestId('pos-workspace-floor').click();
  const freeTable = page.locator('[data-testid^="pos-floor-table-"]').filter({ hasText: 'Trống' }).last();
  await expect(freeTable).toBeVisible();
  const tableId = Number((await freeTable.getAttribute('data-testid'))?.replace('pos-floor-table-', ''));
  await freeTable.click();
  await expect(page.getByTestId('pos-workspace-menu')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('pos-menu-search').fill('Pepsi Tươi Mát Lạnh');
  await page.locator('[data-testid^="menu-item-"]').filter({ hasText: 'Pepsi Tươi Mát Lạnh' }).click();
  await expect(page.getByTestId('pos-order-context')).toContainText('Tại bàn');

  const mobile = await page.getByTestId('pos-open-mobile-cart').isVisible();
  if (mobile) await page.getByTestId('pos-open-mobile-cart').click();
  await page.getByLabel('Mã voucher', { exact: true }).fill(voucherCode);
  await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  const appliedVoucher = page.getByRole('button', { name: 'Gỡ voucher' });
  await expect(appliedVoucher).toBeVisible();
  const phone = `000${String(Date.now()).slice(-7)}`;
  await page.getByTestId('pos-add-customer').click();
  await page.getByTestId('pos-customer-name').fill('Khách thử POS');
  await page.getByTestId('pos-customer-phone').fill(phone);
  const response = page.waitForResponse(r => r.url().endsWith('/api/customers/pos') && r.request().method() === 'POST');
  await page.getByTestId('pos-save-customer').click();
  const created = await response;
  expect(created.status()).toBe(201);
  const customerId = (await created.json()).data.customer.id;
  await expect(page.getByTestId('pos-selected-customer')).toContainText('Khách thử POS');
  if (mobile) await page.getByTestId('pos-return-to-menu').click();

  await page.getByTestId('pos-workspace-floor').click();
  const tableName = await page.getByTestId(`pos-floor-table-${tableId}`).innerText();
  await expect(page.getByTestId('pos-order-context')).toContainText(tableName.split('\n')[0]);
  await page.getByRole('button', { name: 'Đơn mang đi', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Đổi thông tin đơn nháp?' })).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
  await page.getByTestId('pos-workspace-delivery').click();
  await expect(page.getByRole('heading', { name: 'Đơn giao', exact: true })).toBeVisible();
  await page.getByTestId('pos-workspace-menu').click();
  if (mobile) await page.getByTestId('pos-open-mobile-cart').click();
  await expect(page.getByTestId('pos-selected-customer')).toContainText('Khách thử POS');
  await expect(page.getByTestId('pos-cart-summary')).toContainText('1 món');
  await expect(appliedVoucher).toBeVisible();
  await page.getByTestId('btn-open-checkout').click();
  await expect(page.getByText('Khách hàng · Khách thử POS')).toBeVisible();
  const order = page.waitForResponse(r => new URL(r.url()).pathname === '/api/orders' && r.request().method() === 'POST');
  await page.getByTestId('btn-confirm-order').click();
  const saved = await order;
  expect(saved.request().postDataJSON()).toMatchObject({ orderType: 'DINE_IN', tableId, customerId, voucherCode });
  expect(saved.ok()).toBe(true);
  const code = (await saved.json()).data.order.code;
  await page.getByTestId('btn-done-order').click();
  if (mobile) await page.getByTestId('pos-return-to-menu').click();
  await page.getByTestId('pos-workspace-floor').click();
  const occupied = page.getByTestId(`pos-floor-table-${tableId}`);
  await expect(occupied).toContainText('Đang phục vụ');
  await occupied.click();
  await expect(page.getByTestId('pos-order-detail')).toBeVisible();
  await expect(page.getByText(code, { exact: true })).toBeVisible();
});

test('shows delivery progress and payment separately and opens the selected delivery order', async ({ page }) => {
  const listing = page.waitForResponse(r => new URL(r.url()).searchParams.get('orderTypes') === 'DELIVERY');
  await page.getByTestId('pos-workspace-delivery').click();
  const response = await listing;
  expect(response.ok()).toBe(true);
  const { items } = (await response.json()).data;
  expect(items.length).toBeGreaterThan(0);
  expect(items.every((item: { orderType: string }) => item.orderType === 'DELIVERY')).toBe(true);
  const item = items[0];
  const row = page.getByTestId(`pos-delivery-order-${item.id}`);
  await expect(row).toContainText(item.code);
  await expect(row.getByText(/thanh toán/i)).toBeVisible();
  await row.click();
  await expect(page.getByTestId('pos-order-detail')).toBeVisible();
  await expect(page.getByText('Tổng thanh toán', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Về đơn nháp' }).click();
  await expect(page.getByTestId('pos-cart-summary')).toContainText('0 món');
});
