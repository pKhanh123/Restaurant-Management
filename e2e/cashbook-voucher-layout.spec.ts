import { expect, test, type Locator } from '@playwright/test';
import type { CashbookListDto, CashbookSettingsDto } from '../frontend/src/api/cashbook';

const stamp = '2026-12-20T09:00:00.000Z';
const account = { id: 1, code: 'CASH', name: 'Quỹ tiền mặt cơ sở trung tâm và đối soát cuối ngày', type: 'CASH' as const,
  openingBalance: 0, openingAt: stamp, bankName: null, accountNumber: null, walletProvider: null, walletIdentifier: null, isDefault: true, isActive: true };
const categories = [
  { id: 1, code: 'IN', name: 'Khoản thu kiểm tra với tên danh mục dài', direction: 'RECEIPT' as const, affectsBusinessResultDefault: false, isSystem: false, isActive: true },
  { id: 2, code: 'OUT', name: 'Chi vật tư vận hành có tên danh mục rất dài', direction: 'PAYMENT' as const, affectsBusinessResultDefault: true, isSystem: false, isActive: true }
];
const notes = 'Nội dung phiếu dùng để kiểm tra việc xuống dòng khi mô tả dài và số tiền cần đối soát. '.repeat(8).trim();
const items = categories.map((category, index) => ({
  id: index + 1, code: (index ? 'PC' : 'PT') + '-20261220-0000000082-DOISOAT', direction: category.direction,
  status: 'POSTED' as const, occurredAt: stamp, amount: 123456789012, accountId: account.id, categoryId: category.id,
  paymentMethod: 'CASH' as const, note: notes, counterpartyName: 'Đối tác phân phối nguyên liệu khu vực phía Bắc rất dài',
  updatedAt: stamp, sourceType: 'MANUAL', sourceTransactionId: null, sourceCode: 'NGUON-DOISOAT-12345678901234567890',
  sourceInvoiceNumber: null, sourceInvoiceDate: null, account, category
}));
const settings: CashbookSettingsDto = { activatedAt: stamp, activatedByUserId: 1, accounts: [account], categories };
const vouchers: CashbookListDto = {
  items, page: 1, pageSize: 25,
  balanceSummary: { openingBalance: 0, closingBalance: 0, accountCount: 1, from: null, to: null },
  filteredSummary: { rowCount: 2, totalReceipts: items[0].amount, totalPayments: items[1].amount, netMovement: 0 }
};

async function reachable(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await expect.poll(() => control.evaluate(el => {
    const r = el.getBoundingClientRect();
    const elAtCenter = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= window.innerWidth + 1 &&
      r.top >= -1 && r.bottom <= window.innerHeight + 1 && elAtCenter != null && el.contains(elAtCenter);
  })).toBe(true);
}

for (const viewport of [{ width: 320, height: 560 }, { width: 393, height: 620 }, { width: 1280, height: 800 }]) {
  test('cash vouchers remain readable and dialogs reachable at ' + viewport.width + 'px', async ({ page }) => {
    await page.setViewportSize(viewport);
    const writes: string[] = [];
    await page.route(/\/api\/cashbook(?:\/|\?|$)/, async route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'GET') {
        writes.push(path);
        await route.fulfill({ status: 400, json: { error: { message: 'Unexpected write in layout test' } } });
      } else await route.fulfill({ json: { data: path.endsWith('/settings') ? settings : path.endsWith('/source') ? {orders:[],reservation:null,reason:'Phiếu thủ công, không có quan hệ với hóa đơn.'} : path.endsWith('/cashbook') ? vouchers : [] } });
    });
    await page.goto('/');
    const local = process.env.CASHBOOK_LAYOUT_ADMIN_PASSWORD;
    if (local) {
      await page.getByTestId('input-username').fill('admin');
      await page.getByTestId('input-password').fill(local);
      await page.getByTestId('btn-login').click();
    } else await page.getByTestId('demo-btn-admin').click();
    await page.getByTestId('tab-cashbook').click();

    for (const voucher of items) {
      const card = page.getByTestId('cashbook-voucher-' + voucher.id);
      await reachable(card);
      const a = await card.getByTestId('cashbook-voucher-main').boundingBox();
      const b = await card.getByTestId('cashbook-voucher-amount').boundingBox();
      expect(a).not.toBeNull();
      expect(b).not.toBeNull();
      expect(a!.x + a!.width <= b!.x + 1 || a!.y + a!.height <= b!.y + 1).toBe(true);
      await card.click();
      await expect(page.getByText(notes, { exact: true })).toBeVisible();
      await reachable(page.getByRole('button', { name: 'In phiếu', exact: true }));
      const close = page.getByRole('button', { name: 'Đóng', exact: true });
      await reachable(close);
      await close.click();
      await expect(page.getByText(notes, { exact: true })).toBeHidden();
    }

    await page.getByRole('button', { name: 'Lập phiếu', exact: true }).click();
    await page.getByRole('button', { name: 'Phiếu thu', exact: true }).click();
    const payment = page.getByRole('button', { name: 'Phiếu chi', exact: true });
    await reachable(payment);
    const input = page.getByRole('textbox', { name: 'Số tiền (VND)', exact: true });
    const optionBounds = (await payment.boundingBox())!;
    const inputBounds = (await input.boundingBox())!;
    expect(optionBounds.y + optionBounds.height).toBeLessThanOrEqual(inputBounds.y + 1);
    await payment.click();
    await expect(page.getByRole('button', { name: 'Phiếu chi', exact: true })).toBeVisible();
    await input.fill('123456789');
    const save = page.getByRole('button', { name: 'Ghi sổ', exact: true });
    await expect(save).toBeVisible();
    const close = page.getByRole('button', { name: 'Đóng', exact: true });
    await reachable(close);
    await close.click();
    await expect(save).toBeHidden();
    expect(writes).toEqual([]);
  });
}
