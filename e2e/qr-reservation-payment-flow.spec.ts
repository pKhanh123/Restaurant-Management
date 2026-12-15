import { expect, test } from '@playwright/test';

const dishName = 'Gà Rán Giòn Cay (3 Miếng)';

function assertTestDatabase() {
  const development = process.env.DATABASE_URL;
  const testUrl = process.env.TEST_DATABASE_URL;
  const parsed = testUrl ? new URL(testUrl) : null;
  const expected = process.env.PLAYWRIGHT_UI_A_TEST === '1' ? '/crispy_bite_dot_ui_a_browser_test' : process.env.PLAYWRIGHT_INTEGRATION_TEST === '1'
    ? '/crispy_bite_dot_integration_browser_test' : '/crispy_bite_test';
  if (!development || !testUrl || development !== testUrl || parsed?.pathname !== expected ||
      (expected !== '/crispy_bite_test' && parsed.hostname !== '127.0.0.1')) {
    throw new Error('QR E2E chỉ được chạy với DATABASE_URL trỏ tới crispy_bite_test');
  }
}

test('khách QR đặt món sau check-in, bếp chỉ nhận sau xác nhận thanh toán', async ({ page, request, baseURL }) => {
  if (process.env.PLAYWRIGHT_INTEGRATION_TEST === '1') await page.addInitScript(origin => {
    if (location.origin === origin) localStorage.setItem('@crispy_bite_custom_server_host', origin);
  }, new URL(baseURL!).origin);
  test.setTimeout(90_000);
  assertTestDatabase();
  const cashierLogin = await request.post('/api/auth/login', { data: { username: 'cashier', password: 'cashier123' } });
  expect(cashierLogin.ok(), await cashierLogin.text()).toBeTruthy();
  const cashierToken = (await cashierLogin.json()).data.token as string;
  const kitchenLogin = await request.post('/api/auth/login', { data: { username: 'kitchen', password: 'kitchen123' } });
  expect(kitchenLogin.ok(), await kitchenLogin.text()).toBeTruthy();
  const kitchenToken = (await kitchenLogin.json()).data.token as string;
  const cashierHeaders = { Authorization: `Bearer ${cashierToken}` };
  const kitchenHeaders = { Authorization: `Bearer ${kitchenToken}` };
  const settingsResponse = await request.get('/api/cashbook/settings', { headers: cashierHeaders });
  expect(settingsResponse.ok()).toBeTruthy();
  const accounts = (await settingsResponse.json()).data.accounts as Array<{ id: number; type: string; isActive: boolean }>;
  let bankAccount = accounts.find(account => account.type === 'BANK' && account.isActive);
  if (!bankAccount) {
    const adminLogin = await request.post('/api/auth/login', { data: { username: 'admin', password: 'admin123' } });
    expect(adminLogin.ok(), await adminLogin.text()).toBeTruthy();
    const adminToken = (await adminLogin.json()).data.token as string;
    const created = await request.post('/api/cashbook/accounts', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { code: `E2E_BANK_${Date.now()}`, name: 'Ngân hàng E2E', type: 'BANK', bankName: 'Test bank', isDefault: true }
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    bankAccount = (await created.json()).data;
  }
  expect(bankAccount).toBeDefined();

  const tablesResponse = await request.get('/api/tables/public');
  expect(tablesResponse.ok()).toBeTruthy();
  const tables = (await tablesResponse.json()).data.tables as Array<{ id: number; tableNumber: number; capacity: number; status: string; qrCodeToken: string }>;
  const table = tables.find(row => row.status === 'AVAILABLE' && row.capacity >= 2 && row.qrCodeToken);
  expect(table).toBeDefined();

  const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const bookingResponse = await request.post('/api/reservations', { data: {
    name: 'Khách E2E QR', phone: `09${unique.slice(-8)}`,
    scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), partySize: 2
  } });
  expect(bookingResponse.ok(), await bookingResponse.text()).toBeTruthy();
  const booking = (await bookingResponse.json()).data as { code: string; accessToken: string; depositAmount: number };
  const declaration = await request.post(`/api/reservations/public/${booking.accessToken}/payment-declaration`, { data: {} });
  expect(declaration.ok(), await declaration.text()).toBeTruthy();
  const listResponse = await request.get(`/api/reservations?search=${encodeURIComponent(booking.code)}`, { headers: cashierHeaders });
  expect(listResponse.ok()).toBeTruthy();
  const reservation = (await listResponse.json()).data.items.find((row: { code: string }) => row.code === booking.code) as { id: number };
  expect(reservation).toBeDefined();
  const deposit = await request.post(`/api/reservations/${reservation.id}/deposit/confirm`, {
    headers: cashierHeaders,
    data: { amount: booking.depositAmount, paymentMethod: 'BANK_TRANSFER', financialAccountId: bankAccount!.id, externalReference: `E2E-COC-${unique}` }
  });
  expect(deposit.ok(), await deposit.text()).toBeTruthy();
  const checkIn = await request.post(`/api/reservations/${reservation.id}/check-in`, { headers: cashierHeaders, data: { tableId: table!.id } });
  expect(checkIn.ok(), await checkIn.text()).toBeTruthy();

  await page.goto(`/?table=${table!.tableNumber}&token=${encodeURIComponent(table!.qrCodeToken)}&reservationToken=${encodeURIComponent(booking.accessToken)}`);
  // Select the customer's category first: a long menu virtualizes later items on mobile.
  await page.getByRole('tab', { name: /^Gà Rán Giòn Rụm/ }).click();
  await expect(page.getByText(dishName, { exact: true })).toBeVisible();
  await page.getByText(dishName, { exact: true }).click();
  await page.getByTestId('btn-modal-add-to-cart').click();
  await page.getByRole('button', { name: /Xem giỏ hàng có 1 món/ }).click();
  for (let quantity = 1; quantity < 4; quantity++) {
    await page.getByRole('button', { name: `Tăng số lượng ${dishName}` }).click();
  }

  const waitForQuote = () => page.waitForResponse(response => /\/api\/orders\/\d+\/payment-quote$/.test(response.url()) && response.request().method() === 'POST');
  let reports = 0;
  page.on('request', req => {
    if (/\/api\/orders\/\d+\/payment-declaration$/.test(req.url()) && req.method() === 'POST') reports++;
  });
  const initialQuote = waitForQuote();
  await page.getByTestId('customer-cart-modal').getByRole('button', { name: /Tạo order & thanh toán trước/ }).click();
  const quoteResponse = await initialQuote;
  expect(quoteResponse.ok(), await quoteResponse.text()).toBeTruthy();
  const quote = (await quoteResponse.json()).data;
  expect(quote.amountDue).toBeGreaterThan(0);
  expect(quote.order.paymentStatus).toBe('UNPAID');
  await expect(page.getByText(`Thanh toán order ${quote.order.code}`)).toBeVisible();
  await page.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tôi đã chuyển khoản', exact: true })).toBeHidden();
  const unreported = await request.get('/api/orders/payment-confirmations', { headers: cashierHeaders });
  expect((await unreported.json()).data).toContainEqual(expect.objectContaining({
    id: quote.order.id, paymentStatus: 'UNPAID', paymentDeclaration: null
  }));
  await page.reload();
  const reopened = waitForQuote();
  await page.getByRole('button', { name: 'Mở mã QR thanh toán', exact: true }).click();
  expect((await (await reopened).json()).data.order.id).toBe(quote.order.id);
  expect(reports).toBe(0);

  const paymentResponsePromise = page.waitForResponse(response => /\/api\/orders\/\d+\/payment-declaration$/.test(response.url()) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Tôi đã chuyển khoản', exact: true }).click();
  const paymentResponse = await paymentResponsePromise;
  expect(paymentResponse.ok(), await paymentResponse.text()).toBeTruthy();
  const payment = (await paymentResponse.json()).data as { order: { id: number; code: string; paymentStatus: string }; amountDue: number };
  expect(payment.amountDue).toBeGreaterThan(0);
  expect(payment.order.paymentStatus).toBe('WAITING_CONFIRMATION');
  expect(payment.order.id).toBe(quote.order.id);
  expect(payment.amountDue).toBe(quote.amountDue);
  await expect(page.getByRole('button', { name: 'Tôi đã chuyển khoản', exact: true })).toBeHidden();
  await expect(page.getByText('Đã báo chuyển khoản', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mở mã QR thanh toán', exact: true })).toBeHidden();
  expect(reports).toBe(1);

  const before = await request.get('/api/orders?status=PENDING', { headers: kitchenHeaders });
  expect(before.ok()).toBeTruthy();
  expect((await before.json()).data).not.toContainEqual(expect.objectContaining({ id: payment.order.id }));
  const queue = await request.get('/api/orders/payment-confirmations', { headers: cashierHeaders });
  expect(queue.ok()).toBeTruthy();
  expect((await queue.json()).data).toContainEqual(expect.objectContaining({ id: payment.order.id, paymentStatus: 'WAITING_CONFIRMATION' }));

  const confirmed = await request.post(`/api/orders/${payment.order.id}/payment/confirm`, {
    headers: cashierHeaders,
    data: { amount: payment.amountDue, financialAccountId: bankAccount!.id, externalReference: `E2E-ORDER-${unique}` }
  });
  expect(confirmed.ok(), await confirmed.text()).toBeTruthy();
  expect((await confirmed.json()).data.paymentStatus).toBe('PAID');
  const after = await request.get('/api/orders?status=PENDING', { headers: kitchenHeaders });
  expect((await after.json()).data).toContainEqual(expect.objectContaining({ id: payment.order.id, code: payment.order.code }));

  await page.goto('/');
  await page.getByTestId('demo-btn-kitchen').click();
  const ticket = page.getByTestId(`kds-card-${payment.order.code}`);
  await expect(ticket).toBeVisible();
  await expect(ticket).toContainText(dishName);
  const tablePath = `/api/tables/qr/${table!.qrCodeToken}`;
  const guestHeaders = { 'X-Reservation-Token': booking.accessToken };
  expect((await (await request.get(tablePath)).json()).data.table.orders).toEqual([]);
  expect((await (await request.get(tablePath, { headers: guestHeaders })).json()).data.table.orders)
    .toEqual(expect.arrayContaining([expect.objectContaining({ id: payment.order.id })]));
  for (const status of ['PREPARING', 'READY', 'COMPLETED']) {
    expect((await request.patch(`/api/orders/${payment.order.id}/status`, { headers: kitchenHeaders, data: { status } })).status()).toBe(200);
  }
  expect((await request.patch(`/api/tables/${table!.id}/status`, { headers: cashierHeaders, data: { status: 'DIRTY' } })).status()).toBe(200);
  const oldBooking = await request.get(`/api/reservations/public/${booking.accessToken}`);
  expect((await oldBooking.json()).data).toMatchObject({ status: 'COMPLETED', tableOrder: null });
  expect((await (await request.get(tablePath, { headers: guestHeaders })).json()).data.table.orders).toEqual([]);
});
