import { expect, test } from '@playwright/test';

// Browser-only route verification: every request is intercepted; nothing is posted to a real till.
test('cashier follows table → reserved visit → invoice → deposit voucher without writing', async ({ page }) => {
  const stamp = '2026-12-24T05:00:00.000Z';
  const cashier = { id: 16, role: 'CASHIER', username: 'cashier', name: 'Thu ngân mẫu' };
  const table = { id: 5, tableNumber: 18, displayName: 'Bàn 18', isActive: true, capacity: 4,
    status: 'OCCUPIED', orders: [], reservations: [{ id: 7, code: 'DB-17' }] };
  const bank = { id: 19, type: 'BANK', name: 'Ngân hàng mẫu', code: 'BANK', isActive: true };
  const booking = { id: 7, code: 'DB-17', status: 'CHECKED_IN', depositStatus: 'APPLIED_TO_BILL',
    depositAmount: 200000, scheduledAt: stamp, partySize: 2, contactName: 'Khách mẫu', contactPhone: '0900000000', table,
    depositBalance: { received: 200000, applied: 150000, refunded: 0, forfeited: 0, available: 50000 },
    orders: [{ id: 83, code: 'HD-31', finalAmount: 150000, received: 0, applied: 150000, outstanding: 0 }],
    transactions: [{ id: 32, type: 'DEPOSIT', status: 'SUCCESS', amount: 200000, voucher: { id: 97, code: 'PT-19' } },
      { id: 33, type: 'APPLY_TO_BILL', status: 'SUCCESS', amount: 150000, voucher: null }] };
  const invoice = { id: 83, code: 'HD-31', status: 'COMPLETED', paymentStatus: 'PAID', paymentMethod: 'CASH',
    orderType: 'DINE_IN', tableNumber: 18, totalGoods: 150000, totalAfterDiscount: 150000, finalAmount: 150000, paidAmount: 150000,
    vatAmount: 0, discountAmount: 0, deliveryFee: 0, createdAt: stamp, itemCount: 0, items: [],
    reconciliation: { reservationId: 7, totals: { invoiceAmount: 150000, directReceived: 0, depositApplied: 150000,
      refundDue: 0, refunded: 0, netReceived: 150000, outstanding: 0 }, entries: [], issues: [] } };
  const voucher = { id: 97, code: 'PT-19', sourceCode: 'KHÔNG DÙNG MÃ NÀY', sourceType: 'RESERVATION_DEPOSIT',
    sourceTransactionId: 32, direction: 'RECEIPT', status: 'POSTED', amount: 200000, account: bank,
    accountId: bank.id, paymentMethod: 'BANK_TRANSFER', updatedAt: stamp, occurredAt: stamp };
  const pag = { page: 1, totalPages: 1, totalRows: 1 };
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  const reads: string[] = [], writes: string[] = [];
  await page.addInitScript(() => localStorage.setItem('@crispy_bite_custom_server_host', 'http://127.0.0.1:51793'));
  await page.routeWebSocket('**/socket.io/**', s => s.close());
  await page.route('**/socket.io/**', r => r.abort());
  await page.route('**/api/**', async r => {
    const req = r.request(), path = new URL(req.url()).pathname;
    const send = (data: unknown) => r.fulfill({ headers, json: { data } });
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    if (path === '/api/auth/login') return send({ user: cashier, token: 'booking-qa-only' });
    if (req.method() !== 'GET') { writes.push(path); return r.abort(); }
    reads.push(path);
    if (path === '/api/menu') return send({ categories: [] });
    if (path === '/api/tables') return send({ tables: [table] });
    if (path === '/api/reservations') return send({ items: [booking], pagination: pag });
    if (path === '/api/reservations/7') return send(booking);
    if (path.endsWith('/assignees')) return send({ assignees: [], safeDefaultEmployeeId: null });
    if (path === '/api/orders/invoices') return send({ items: [invoice], pagination: pag, summary: { totalFinal:150000, totalPaid:150000 } });
    if (path === '/api/orders/invoices/83') return send({ invoice });
    if (path === '/api/cashbook/vouchers/97') return send(voucher);
    if (path === '/api/cashbook/vouchers/97/source') return send({ orders: [], reservation: { id: 7, code: 'DB-17' }, reason: null });
    if (path === '/api/cashbook/settings') return send({ categories: [], accounts: [bank], activatedAt: stamp });
    if (path === '/api/cashbook') return send({ items: [voucher], page: 1, pageSize: 25, totalRows: 1,
      balanceSummary: { openingBalance: 0, closingBalance: 200000, accountCount: 1 }, filteredSummary: { rowCount: 1, totalReceipts: 200000, totalPayments: 0, netMovement: 200000 } });
    return send([]);
  });
  await page.goto('/local-preview');
  await page.getByTestId('demo-btn-cashier').click();
  await page.getByTestId('tab-tables').click();
  await page.getByTestId('table-card-18').click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Xem đặt bàn DB-17').click();
  await expect(page.getByText('Cọc còn lại', { exact: true })).toBeVisible();
  await expect(page.getByText('50.000 đ', { exact: true })).toBeVisible();
  await button('Xem hóa đơn HD-31').click();
  await button('Xem đặt bàn nguồn #7').click();
  await button('Xem phiếu PT-19').click();
  await button('Xem đặt bàn DB-17').click();
  await expect(button('Xem hóa đơn HD-31')).toBeVisible();
  expect(reads).toEqual(expect.arrayContaining(['/api/reservations/7','/api/orders/invoices/83','/api/cashbook/vouchers/97/source']));
  expect(writes).toEqual([]);
});
