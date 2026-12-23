import { expect, test } from '@playwright/test';

test('the QR cart quantity ignores invalid edits without changing the order draft', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.addInitScript(value => {
    if (window.location.origin === value) window.localStorage.setItem('@crispy_bite_custom_server_host', value);
  }, origin);
  const dish = 'Món mẫu kiểm tra số lượng';
  await page.route('**/api/menu', route => route.fulfill({ json: { data: { categories: [{
    id: 1, name: 'Thực đơn mẫu', menuItems: [{ id: 11, categoryId: 1, name: dish, description: 'Món mẫu',
      basePrice: 20000, isAvailable: true, menuType: 'FOOD', itemType: 'NORMAL', trackStock: false, modifierGroups: [] }]
  }] } } }));
  await page.route('**/api/tables/**', route => route.fulfill({ json: { data: { table: {
    id: 1, tableNumber: 1, name: 'Bàn 01', status: 'AVAILABLE', orders: [], activeOrders: [], currentOrder: null
  } } } }));
  await page.route('**/api/orders**', route =>
    route.request().method() === 'GET' ? route.fallback() : route.abort());

  await page.goto('/?table=1&token=layout-fixture&reservationToken=layout-fixture');
  await page.getByText(dish, { exact: true }).click();
  await page.getByRole('button', { name: /Xem giỏ hàng có 1 món/ }).click();
  const cart = page.getByTestId('customer-cart-modal');
  const quantity = cart.getByTestId('customer-quantity-0');
  await quantity.fill('12');
  await expect(quantity).toHaveValue('12');
  await expect(cart.getByText('12 món đang chờ gửi bếp')).toBeVisible();

  for (const invalid of ['abc', '1.5', '-2', '1,5', '1e2', '2 món', ' 2 ']) {
    // A full text replacement exercises the same change handler as a multi-character paste.
    await quantity.fill(invalid);
    await expect(quantity).toHaveValue('12');
    await expect(cart.getByText('12 món đang chờ gửi bếp')).toBeVisible();
  }
  await quantity.press('End');
  await quantity.pressSequentially('abc');
  await expect(quantity).toHaveValue('12');

  for (const invalid of ['', '0']) {
    await quantity.fill(invalid);
    await expect(quantity).toHaveValue(invalid);
    await quantity.press('Tab');
    await expect(quantity).toHaveValue('12');
  }
  await quantity.fill('');
  await quantity.pressSequentially('5');
  await expect(quantity).toHaveValue('5');
  await cart.getByRole('button', { name: 'Tăng số lượng ' + dish }).click();
  await expect(quantity).toHaveValue('6');
  await cart.getByRole('button', { name: 'Giảm số lượng ' + dish }).click();
  await expect(quantity).toHaveValue('5');
});
