import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';

const originalTotal = 108_000;
const adjustedTotal = 64_800;
const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

async function created(response: APIResponse) {
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).data;
}

async function fixture(request: APIRequestContext) {
  const admin = await request.post('/api/auth/login', {
    data: { username: 'admin', password: process.env.SEED_ADMIN_PASSWORD ?? 'admin123' }
  });
  expect(admin.status()).toBe(200);
  const headers = { Authorization: `Bearer ${(await admin.json()).data.token}` };
  const name = `Món kiểm thử ${randomUUID().slice(0, 8)}`;
  const { category } = await created(await request.post('/api/menu/categories', { headers, data: { name } }));
  const { menuItem } = await created(await request.post('/api/menu', {
    headers, data: { categoryId: category.id, name, basePrice: 20_000 }
  }));
  return { headers, name, menuId: menuItem.id as number };
}

async function openCashier(page: Page) {
  await page.goto('/');
  await page.getByTestId('input-username').fill('cashier');
  await page.getByTestId('input-password').fill(process.env.SEED_CASHIER_PASSWORD ?? 'cashier123');
  await page.getByTestId('btn-login').click();
  await expect(page.getByTestId('tab-pos')).toBeVisible();
}

type CheckoutOrder = { id: number; finalAmount: number; items: Array<{ id: number }> };

async function reviewChangedPayment(
  page: Page, request: APIRequestContext, headers: Record<string, string>,
  order: CheckoutOrder, payButtonId: string, afterReload: () => Promise<void>
) {
  expect(order.finalAmount).toBe(originalTotal);
  const payPath = `/api/orders/${order.id}/pay`;
  await page.route(`**${payPath}`, async route => {
    // Change the order after the browser has captured the amount being confirmed.
    const cancelled = await request.post(`/api/orders/${order.id}/items/${order.items[0].id}/cancel`, {
      headers, data: { quantity: 2, reason: 'Khách đổi số phần', requestId: randomUUID() }
    });
    expect(cancelled.status(), await cancelled.text()).toBe(200);
    expect((await cancelled.json()).data.finalAmount).toBe(adjustedTotal);
    await route.continue();
  }, { times: 1 });

  const pay = page.getByTestId(payButtonId);
  const submit = async () => {
    const [response] = await Promise.all([
      page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === payPath),
      pay.click()
    ]);
    return response;
  };
  const rejected = await submit();
  expect(rejected.request().postDataJSON()).toMatchObject({ expectedInvoiceTotal: originalTotal });
  expect(rejected.status()).toBe(409);
  await afterReload();
  const invoice = await request.get(`/api/orders/invoices/${order.id}`, { headers });
  expect(invoice.status()).toBe(200);
  expect((await invoice.json()).data.invoice).toMatchObject({ paymentStatus: 'UNPAID', finalAmount: adjustedTotal, paidAmount: 0 });

  const confirmed = await submit();
  expect(confirmed.request().postDataJSON()).toMatchObject({ expectedInvoiceTotal: adjustedTotal });
  expect(confirmed.status()).toBe(200);
  expect((await confirmed.json()).data.order).toMatchObject({ paymentStatus: 'PAID', finalAmount: adjustedTotal });
}

test('POS reloads a changed invoice and waits for a second payment confirmation', async ({ page, request }) => {
  const { headers, name, menuId } = await fixture(request);
  await openCashier(page);
  await page.getByTestId('pos-menu-search').fill(name);
  await page.getByTestId(`menu-item-${menuId}`).click();
  const quantity = page.getByTestId('pos-quantity-0');
  if (!(await quantity.isVisible())) await page.getByTestId('pos-open-mobile-cart').click();
  await quantity.fill('5');
  await page.getByTestId('btn-open-checkout').click();
  await page.getByTestId('btn-takeaway').click();
  const [response] = await Promise.all([
    page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/orders'),
    page.getByTestId('btn-confirm-order').click()
  ]);
  expect(response.status(), await response.text()).toBe(201);
  const order = (await response.json()).data.order as CheckoutOrder;
  await expect(page.getByTestId('pos-amount-due')).toContainText(currency.format(originalTotal));
  await reviewChangedPayment(page, request, headers, order, 'pos-collect-created-order', async () => {
    await expect(page.getByTestId('pos-amount-due')).toContainText(currency.format(adjustedTotal));
    await expect(page.getByText(/Kiểm tra số tiền trước khi xác nhận lại/)).toBeVisible();
  });
});

test('table checkout reloads a changed invoice and waits for a second payment confirmation', async ({ page, request }) => {
  const { headers, name, menuId } = await fixture(request);
  const table = await created(await request.post('/api/tables', { headers, data: { displayName: name } }));
  const { order } = await created(await request.post('/api/orders', {
    headers, data: { orderType: 'DINE_IN', tableId: table.id, items: [{ menuItemId: menuId, quantity: 5 }], idempotencyKey: randomUUID() }
  }));
  await openCashier(page);
  await page.getByTestId('tab-tables').click();
  await page.getByTestId(`table-card-${table.tableNumber}`).click();
  const pay = page.getByTestId('btn-confirm-pay');
  await expect(pay).toContainText(currency.format(originalTotal));
  await reviewChangedPayment(page, request, headers, order, 'btn-confirm-pay', async () => {
    await expect(pay).toContainText(currency.format(adjustedTotal));
    await expect(page.getByText(/Kiểm tra số tiền trước khi xác nhận lại/)).toBeVisible();
  });
});
