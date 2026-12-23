import { expect, test } from '@playwright/test';

for (const width of [320, 393, 1280]) {
  test(`report date popup keeps the last week reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 350 });
    await page.goto('/');
    const local = process.env.CASHBOOK_LAYOUT_ADMIN_PASSWORD;
    if (local) {
      await page.getByTestId('input-username').fill('admin');
      await page.getByTestId('input-password').fill(local);
      await page.getByTestId('btn-login').click();
    } else await page.getByTestId('demo-btn-admin').click();
    await page.getByTestId('reports-workspace-sales').click();
    await page.getByRole('button', { name: 'Mở bảng chọn ngày' }).click();
    const picker = page.getByTestId('date-picker-modal');
    const lastWeek = picker.getByRole('button', { name: 'Ngày 28', exact: true });
    await lastWeek.scrollIntoViewIfNeeded();
    await expect(lastWeek).toBeInViewport({ ratio: 1 });
    await expect.poll(() => lastWeek.evaluate(el => {
      const r = el.getBoundingClientRect();
      const center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!center && el.contains(center);
    })).toBe(true);
    await picker.getByRole('button', { name: 'Đóng bộ chọn ngày' }).click();
    await expect(picker).toBeHidden();
  });
}
