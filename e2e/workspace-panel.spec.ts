import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 393, height: 720 }, { width: 1024, height: 670 }, { width: 1440, height: 780 }]) {
  test(`workspace navigation does not cover the active page at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByTestId('demo-btn-admin').click();
    const navigation = page.getByTestId('workspace-navigation');
    const toggle = page.getByTestId('workspace-navigation-toggle');
    const screen = page.getByTestId('workspace-active-screen');
    await expect(navigation).toBeVisible();
    await page.getByTestId('tab-employees').click();
    await expect(screen.getByTestId('employee-search')).toBeVisible();
    const filters = screen.getByTestId('employee-filter-panel');
    await expect(filters).toHaveCount(0);
    const employeeToggle = screen.getByTestId('employee-filters-toggle');
    await employeeToggle.click();
    await expect(filters).toBeVisible();
    await employeeToggle.click();
    await expect(filters).toHaveCount(0);
    const before = (await screen.boundingBox())!;
    expect(before.x).toBeLessThanOrEqual(2);
    expect(before.width).toBeGreaterThanOrEqual(viewport.width - 2);
    await toggle.click();
    await expect(navigation).toHaveCount(0);
    await expect(screen.getByTestId('employee-search')).toBeVisible();
    expect((await screen.boundingBox())!.height).toBeGreaterThan(before.height);
    await expect(toggle).toHaveAccessibleName('Hiện điều hướng');
    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Ẩn điều hướng');
    for (const id of ['audit', 'cashbook', 'reports']) {
      await page.getByTestId(`tab-${id}`).click();
      await expect(page.getByTestId(`tab-${id}`)).toHaveAttribute('aria-selected', 'true');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });
}