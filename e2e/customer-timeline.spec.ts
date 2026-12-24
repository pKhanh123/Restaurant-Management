import { expect, test } from '@playwright/test';

test('admin opens the correct customer history, pages by cursor and reaches the source invoice', async ({ page }) => {
  const stamp = '2026-12-24T05:00:00.000Z';
  const base = { name: 'Cùng tên mẫu', phone: null, group: null, type: 'INDIVIDUAL', isActive: true,
    totalSales: 200000, netSales: 200000, outstandingDebt: 0, lastTransactionAt: null };
  const a = { ...base, id: 46, code: 'KH-HIS-46' };
  const b = { ...base, id: 47, code: 'KH-HIS-47' };
  const event = { id: 301, kind: 'RESERVATION_DEPOSIT', subtype: 'APPLY_TO_BILL', status: 'SUCCESS', code: 'DB-405',
    amount: 80000, cashDirection: null, occurredAt: stamp, scheduledAt: null, method: null, paymentStatus: null,
    target: { kind: 'reservation', id: 912 } };
  const order = { id: 302, kind: 'ORDER', subtype: null, status: 'COMPLETED', code: 'HD-632',
    amount: 200000, cashDirection: null, occurredAt: stamp, scheduledAt: null, method: null, paymentStatus: 'PAID',
    target: { kind: 'invoice', id: 601 } };
  const invoice = { id: 601, code: 'HD-632', status: 'COMPLETED', paymentStatus: 'PAID', orderType: 'DINE_IN',
    tableNumber: 1, totalGoods: 200000, finalAmount: 200000, totalAfterDiscount: 200000, paidAmount: 200000,
    vatAmount: 0, discountAmount: 0, deliveryFee: 0, createdAt: stamp, itemCount: 0, items: [] };
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  const historyReads: string[] = [];
  const invoiceReads: string[] = [];
  const writes: string[] = [];
  await page.addInitScript(() => localStorage.setItem('@crispy_bite_custom_server_host', 'http://127.0.0.1:51793'));
  await page.routeWebSocket('**/socket.io/**', s => s.close());
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/**', async r => {
    const req = r.request(), url = new URL(req.url()), path = url.pathname;
    const send = (data: unknown) => r.fulfill({ headers, json: { data } });
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    if (path === '/api/auth/login') return send({ token: 'fixture-only', user: { id: 1, username: 'admin', name: 'Admin', role: 'ADMIN' } });
    if (req.method() !== 'GET') { writes.push(path); return r.abort(); }
    if (path === '/api/customers') return send({ items: [a, b], pagination: { page: 1, totalPages: 1, totalRows: 2 },
      summary: { totalSales: 400000, netSales: 400000, outstandingDebt: 0 } });
    if (path === '/api/customers/46/timeline') {
      historyReads.push(path + ':' + (url.searchParams.get('cursor') ?? 'first'));
      return send(url.searchParams.has('cursor') ? { events: [order], nextCursor: null } : { events: [event], nextCursor: 'next-only-for-46' });
    }
    if (path === '/api/customers/47/timeline') {
      historyReads.push(path);
      return send({ events: [], nextCursor: null });
    }
    if (path === '/api/orders/invoices/601') { invoiceReads.push(path); return send({ invoice }); }
    if (path === '/api/orders/invoices') return send({ items: [invoice], summary: {}, pagination: { page: 1, totalRows: 1, totalPages: 1 } });
    if (path === '/api/menu') return send({ categories: [] });
    if (path === '/api/tables') return send({ tables: [] });
    return send([]);
  });
  await page.goto('/local-preview');
  await page.getByTestId('demo-btn-admin').click();
  await page.getByTestId('tab-customers').click();
  await page.getByTestId('customer-history-47').click();
  const history = page.getByTestId('customer-timeline');
  await expect(history.getByText('Chưa có chứng từ gắn với khách hàng này.')).toBeVisible();
  await history.getByRole('button', { name: 'Đóng lịch sử', exact: true }).click();
  await page.getByTestId('customer-history-46').click();
  await expect(history.getByText(/Áp cọc vào hóa đơn, không thu thêm/)).toBeVisible();
  await expect(history.getByText('80.000 đ', { exact: true })).toBeVisible();
  await history.getByRole('button', { name: 'Xem thêm mốc cũ' }).click();
  await expect(history.getByText(/HD-632/)).toBeVisible();
  await expect(history.getByText(/Đã thanh toán/)).toBeVisible();
  await history.getByRole('button', { name: 'Xem hóa đơn', exact: true }).click();
  await expect(history).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Đóng chi tiết hóa đơn' })).toBeVisible();
  expect(historyReads).toEqual(['/api/customers/47/timeline', '/api/customers/46/timeline:first', '/api/customers/46/timeline:next-only-for-46']);
  expect(invoiceReads).toEqual(['/api/orders/invoices/601']);
  expect(writes).toEqual([]);
});
