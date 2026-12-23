import { expect, test, type Locator } from '@playwright/test';

async function reachable(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await expect.poll(() => control.evaluate(el => {
    const r = el.getBoundingClientRect();
    const center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 &&
      r.top >= -1 && r.bottom <= innerHeight + 1 && center != null && el.contains(center);
  })).toBe(true);
}

async function separate(first: Locator, second: Locator) {
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  const a = (await first.boundingBox())!;
  const b = (await second.boundingBox())!;
  expect(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) <= 1 ||
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) <= 1).toBe(true);
}

const dish = 'Gà mẫu thử bố cục với tên món dài';
const table = { id: 1, tableNumber: 1, name: 'Bàn 01', status: 'AVAILABLE', orders: [], activeOrders: [], currentOrder: null };

for (const width of [320, 393, 1280]) {
  test(`QR cart fields and actions remain reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 500 ? 530 : 760 });
    await page.route('**/api/menu', route => route.fulfill({ json: { data: { categories: [{
      id: 1, name: 'Thử giao diện', menuItems: [{ id: 11, categoryId: 1, name: dish, description: 'Món mẫu',
        basePrice: 69000, isAvailable: true, menuType: 'FOOD', itemType: 'NORMAL', trackStock: false, modifierGroups: [] }]
    }] } } }));
    await page.route('**/api/tables/**', route => route.fulfill({ json: { data: { table } } }));
    await page.goto('/?table=1&token=layout-fixture&reservationToken=layout-fixture');
    await page.getByText(dish, { exact: true }).click();
    await page.getByRole('button', { name: /Xem giỏ hàng có 1 món/ }).click();
    const cart = page.getByTestId('customer-cart-modal');
    const quantity = cart.getByTestId('customer-quantity-0');
    await quantity.click();
    await quantity.fill('12');
    await quantity.press('Tab');
    await expect(quantity).toHaveValue('12');
    await expect(cart.getByText('12 món đang chờ gửi bếp')).toBeVisible();
    const displayedTotal = cart.getByRole('button', { name: /894[.,]240/ });
    await expect(displayedTotal).toBeVisible();
    await quantity.fill('0');
    await quantity.press('Tab');
    await expect(quantity).toHaveValue('12');
    await cart.getByRole('button', { name: 'Tăng số lượng ' + dish }).click();
    await expect(quantity).toHaveValue('13');
    await cart.getByRole('button', { name: 'Giảm số lượng ' + dish }).click();
    await expect(quantity).toHaveValue('12');
    const header = cart.getByRole('heading', { name: /Giỏ hàng Bàn/ });
    const close = cart.getByRole('button', { name: 'Đóng giỏ hàng' });
    await separate(header, close);
    await reachable(close);
    const note = cart.getByPlaceholder('VD: Không cay, cho nhiều đá, mang ra cùng lúc...');
    const voucher = cart.getByPlaceholder('Nhập mã (VD: CRISPY10, GIAM20K)');
    const submit = cart.getByRole('button', { name: /Tạo order & thanh toán trước/ });
    const addMore = cart.getByRole('button', { name: 'Chọn thêm món' });
    await note.fill('Không cay; dùng kiểm tra bố cục.'.repeat(4));
    await voucher.fill('GIAODIEN123');
    await reachable(voucher);
    await separate(voucher, cart.getByRole('button', { name: 'Áp dụng' }));
    await separate(addMore, submit);
    await reachable(submit);

    // Short visual area approximates the space left by an on-screen keyboard.
    await page.setViewportSize({ width, height: 335 });
    await note.focus();
    await reachable(note);
    await reachable(voucher);
    await reachable(submit);
    await expect(voucher).toHaveValue('GIAODIEN123');
    await close.click();
    await expect(cart).toBeHidden();
  });

  test(`booking and Wi-Fi form remain readable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 380 });
    await page.goto('/?booking=1');
    const date = page.getByRole('textbox', { name: 'Ngày (YYYY-MM-DD)' });
    const time = page.getByRole('textbox', { name: 'Giờ (24h)' });
    await separate(date, time);
    await reachable(date);
    await reachable(time);
    await reachable(page.getByRole('textbox', { name: 'Ghi chú cho nhà hàng' }));
    await reachable(page.getByRole('button', { name: 'Đặt bàn và xem tiền cọc' }));
    await page.goto('/');
    await page.getByRole('button', { name: /Cấu hình kết nối Wi-Fi máy chủ/ }).click();
    const close = page.getByRole('button', { name: 'Đóng modal' });
    await separate(page.getByText('Kết nối Máy chủ (Wi-Fi)', { exact: true }), close);
    const server = page.getByRole('textbox', { name: 'Địa chỉ IP hoặc URL máy chủ' });
    await reachable(server);
    await server.fill('http://127.0.0.1:4000');
    await reachable(page.getByRole('button', { name: 'Áp dụng IP này' }));
    await close.click();
    await expect(server).toBeHidden();
  });
  test(`QR payment popup and kiosk remain reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 350 });
    const button = page.getByTestId('kiosk-save-credential');
    await page.goto('/kiosk-cham-cong');
    const credential = page.getByTestId('kiosk-credential-input');
    await credential.fill('layout-fixture-not-sent');
    await separate(credential, button);
    await reachable(button);

    const order = { id: 11, code: 'LAYOUT-000000000000000018', status: 'PENDING', paymentStatus: 'UNPAID',
      items: [], finalAmount: 74850, createdAt: '2026-12-23T00:00:00.000Z' };
    await page.route('**/api/tables/**', route => route.fulfill({ json: { data: { table: { ...table, status: 'OCCUPIED', orders: [order] } } } }));
    const transferContent = 'THU-QR-TEST-01234567890123456789012345678901234567890123456789';
    await page.route('**/api/orders/11/payment-quote', route => route.fulfill({
      json: { data: { order, paymentStatus: 'UNPAID', amountDue: 74850, transferContent,
        paymentInstructions: { qrUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' } } }
    }));
    await page.goto('/?table=1&token=layout-fixture&reservationToken=layout-fixture');
    await page.getByRole('button', { name: 'Mở mã QR thanh toán', exact: true }).click();
    const transfer = page.getByText(transferContent, { exact: true });
    const declare = page.getByRole('button', { name: 'Tôi đã chuyển khoản' });
    const close = page.getByRole('button', { name: 'Đóng', exact: true });
    await reachable(transfer);
    await separate(transfer, declare);
    await reachable(declare);
    await reachable(close);
    await close.click();
    await expect(declare).toBeHidden();
  });
}
