import { expect, test } from '@playwright/test';

test('staff quote is required on POS, table and invoice; stale quote requires reload', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('@crispy_bite_custom_server_host', 'http://127.0.0.1:51793'));
  await page.routeWebSocket('**/socket.io/**', s => s.close());
  await page.route('**/socket.io/**', r => r.abort());
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  const date = '2026-12-24T05:00:00.000Z';
  const dish = { id: 9, name: 'Set cọc mẫu', basePrice: 120000, isAvailable: true, isActive: true, trackStock: false, modifierGroups: [] };
  const visit = { id: 17, code: 'DB-17', contactName: 'Khách mẫu' };
  const order = { id: 41, code: 'HD-41', tableId: 8, tableNumber: 18, reservationId: 17, status: 'PENDING', paymentStatus: 'UNPAID',
    createdAt: date, createdByUserId: 4, createdByUser: { id: 4, name: 'Thu ngân mẫu' }, orderType: 'DINE_IN',
    finalAmount: 130000, totalGoods: 130000, totalAfterDiscount: 130000, totalAmount: 130000, vatAmount: 0, discountAmount: 0,
    deliveryFee: 0, paidAmount: 0, itemCount: 1, items: [{ id: 9, quantity: 1, menuItemId: 9, menuItemName: dish.name, unitPrice: 130000, subtotal: 130000 }], updatedAt: date };
  let reserved = false, remaining = 80000, staleSent = false, settled = false;
  const quotes: number[] = [];
  const pays: Array<Record<string, any>> = [];
  await page.route('**/api/**', async r => {
    const req = r.request(), path = new URL(req.url()).pathname;
    const send = (data: unknown) => r.fulfill({ headers, json: { data } });
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    if (path === '/api/auth/login') return send({ user: { id: 4, role: 'CASHIER', username: 'cashier', name: 'Thu ngân mẫu' }, token: 'staff-booking-only' });
    if (path === '/api/menu') return send({ categories: [{ id: 1, name: 'Món chính', menuItems: [dish] }] });
    if (path === '/api/tables') return send({ tables: [{ id: 8, tableNumber: 18, displayName: 'Bàn 18', capacity: 4, isActive: true,
      status: 'OCCUPIED', reservations: [visit], orders: reserved ? [order] : [] }] });
    if (path.endsWith('/assignees')) return send({ assignees: [], safeDefaultEmployeeId: null });
    if (path === '/api/orders' && req.method() === 'POST') {
      expect(req.postDataJSON()).toMatchObject({ tableId: 8, reservationId: 17 });
      reserved = true;
      return send({ order });
    }
    if (path.endsWith('/41/staff-payment-quote')) {
      quotes.push(remaining);
      return send({ orderId: 41, reservationId: 17, totalAmount: 130000, availableDeposit: remaining, appliedDeposit: remaining, amountDue: 130000 - remaining });
    }
    if (path.endsWith('/41/pay')) {
      pays.push(req.postDataJSON());
      if (!staleSent) {
        staleSent = true; remaining = 30000;
        return r.fulfill({ headers, status: 409, json: { error: { message: 'Số cọc đã đổi. Tải lại số cần thu.' } } });
      }
      settled = true;
      return send({ order: { ...order, paymentStatus: 'PAID', paymentMethod: 'CASH' } });
    }
    if (path === '/api/orders/invoices') return send({ items: [order], pagination: { page: 1, totalRows: 1, totalPages: 1 },
      summary: { totalFinal: 130000, totalPaid: settled ? 130000 : 0 } });
    if (path === '/api/orders/invoices/41') return send({ invoice: settled ? { ...order, paymentStatus: 'PAID', paymentMethod: 'CASH' } : order });
    if (path === '/api/cashbook/settings') return send({ accounts: [], categories: [], activatedAt: null });
    if (req.method() !== 'GET') return r.abort();
    return send([]);
  });

  await page.goto('/local-preview');
  await page.getByTestId('demo-btn-cashier').click();
  await page.locator('[data-testid^="menu-item-"]').filter({ hasText: dish.name }).click();
  const add = page.getByTestId('btn-modal-add-to-cart');
  if (await add.isVisible()) await add.click();
  const checkout = page.getByTestId('btn-open-checkout');
  if (!(await checkout.isVisible())) await page.getByTestId('pos-open-mobile-cart').click();
  await checkout.click();
  await page.getByTestId('pos-table-option-18').click();
  const option = page.getByTestId('pos-booking-option-17');
  await expect(option).toHaveAttribute('aria-checked', 'false');
  await option.click();
  await expect(option).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('btn-confirm-order').click();
  const amount = page.getByTestId('staff-deposit-amount-due');
  await expect(amount).toHaveText('Cần nhận thêm: 50.000 đ');
  await page.getByTestId('pos-collect-created-order').click();
  await expect(page.getByTestId('pos-collect-created-order')).toBeDisabled();
  await expect(page.getByText('Số cọc đã đổi. Tải lại số cần thu.')).toBeVisible();
  await page.getByRole('button', { name: 'Tải số cần thu', exact: true }).click();
  await expect(amount).toHaveText('Cần nhận thêm: 100.000 đ');
  await page.getByTestId('btn-done-order').click();

  if (await page.getByTestId('pos-return-to-menu').isVisible()) await page.getByTestId('pos-return-to-menu').click();
  await page.getByTestId('pos-workspace-floor').click();
  await page.getByTestId('pos-floor-table-8').click();
  await page.getByTestId('pos-collect-saved-order').click();
  await expect(page.getByTestId('pos-order-payment-form')).toBeVisible();
  await expect(amount).toHaveText('Cần nhận thêm: 100.000 đ');
  await page.getByRole('button', { name: 'Đóng thanh toán', exact: true }).click();

  await page.getByTestId('tab-tables').click();
  await page.getByTestId('table-card-18').click();
  await expect(amount).toHaveText('Cần nhận thêm: 100.000 đ');
  await page.getByRole('button', { name: 'Đóng chi tiết bàn', exact: true }).click();
  await page.getByTestId('tab-orders').click();
  await page.getByText(order.code, { exact: true }).click();
  await expect(amount).toHaveText('Cần nhận thêm: 100.000 đ');
  await page.getByTestId('invoice-collect-booking').click();
  await expect(page.getByTestId('invoice-collect-booking')).toHaveCount(0);
  expect(pays.map(p => p.expectedQuote)).toEqual([
    expect.objectContaining({ orderId: 41, reservationId: 17, amountDue: 50000 }),
    expect.objectContaining({ orderId: 41, reservationId: 17, amountDue: 100000 })
  ]);
  expect(quotes).toEqual([80000, 30000, 30000, 30000, 30000]);
});
