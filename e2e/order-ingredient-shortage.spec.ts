import { expect, test } from '@playwright/test';

test('QR keeps 5,000 portions editable and shows the server shortage without starting payment', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 620 });
  const dish = 'Món mẫu kiểm tra tồn nguyên liệu';
  const shortage = 'Không đủ nguyên liệu để chuẩn bị số lượng đã chọn. Vui lòng giảm số lượng hoặc liên hệ nhân viên.';
  const table = { id: 1, tableNumber: 1, orders: [], status: 'AVAILABLE' };
  const attempts: number[] = [];
  const unexpectedWrites: string[] = [];
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  await page.routeWebSocket('**/socket.io/**', socket => socket.close());
  await page.route('**/api/**', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (req.method() === 'POST' && path === '/api/orders') {
      attempts.push(req.postDataJSON().items[0].quantity);
      return route.fulfill({ status: 409, headers, json: { error: { message: shortage } } });
    }
    if (req.method() !== 'GET') {
      unexpectedWrites.push(path);
      return route.abort();
    }
    if (path === '/api/menu') return route.fulfill({ headers, json: { data: { categories: [{
      id: 1, name: 'Kiểm thử', menuItems: [{ id: 7, categoryId: 1, name: dish, basePrice: 49000,
        isAvailable: true, menuType: 'FOOD', itemType: 'NORMAL', trackStock: false, modifierGroups: [] }]
    }] } } });
    if (path.startsWith('/api/tables/')) return route.fulfill({ headers, json: { data: { table } } });
    return route.fulfill({ headers, json: { data: [] } });
  });
  await page.goto('/?table=1&token=layout-fixture&reservationToken=layout-fixture');
  await page.getByText(dish, { exact: true }).click();
  await page.getByRole('button', { name: /Xem giỏ hàng có 1 món/ }).click();
  const cart = page.getByTestId('customer-cart-modal');
  const quantity = cart.getByTestId('customer-quantity-0');
  await quantity.fill('5000');
  await cart.getByRole('button', { name: /Tạo order & thanh toán trước/ }).click();
  await expect(cart.getByText(shortage, { exact: true })).toBeVisible();
  await expect(quantity).toHaveValue('5000');
  await quantity.fill('2');
  await expect(cart.getByText(shortage)).toBeHidden();
  expect(attempts).toEqual([5000]);
  expect(unexpectedWrites).toEqual([]);
});
