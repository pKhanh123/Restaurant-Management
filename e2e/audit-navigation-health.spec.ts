import { expect, test } from '@playwright/test';

const tabs = {
  admin: ['reports', 'menu', 'pricing', 'inventory', 'orders', 'vouchers', 'customers', 'employees', 'reservations', 'tables', 'audit', 'cashbook'],
  cashier: ['pos', 'tables', 'reservations', 'orders', 'cashbook'],
  kitchen: ['kds']
} as const;

const actorFitsCard = (element: HTMLElement) => {
  const actorBounds = element.getBoundingClientRect();
  const cardBounds = element.closest('[data-testid^="audit-record-"]')!.getBoundingClientRect();
  return actorBounds.left >= cardBounds.left && actorBounds.right <= cardBounds.right + 1;
};

for (const viewport of [{ width: 320, height: 640 }, { width: 393, height: 851 }, { width: 1440, height: 900 }]) {
  for (const role of ['admin', 'cashier', 'kitchen'] as const) {
    test(`${role} navigation loads without server or browser errors at ${viewport.width}px`, async ({ page }, testInfo) => {
      test.setTimeout(90_000);
      await page.setViewportSize(viewport);
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(`browser: ${error.message}`));
      page.on('response', response => {
        if (response.status() >= 500 && new URL(response.url()).pathname.startsWith('/api/')) {
          errors.push(`API ${response.status()}: ${new URL(response.url()).pathname}`);
        }
      });
      await page.goto('/');
      await page.getByTestId(`demo-btn-${role}`).click();
      await expect(page.getByTestId('btn-logout')).toBeVisible();

      for (const tab of tabs[role]) {
        await test.step(tab, async () => {
          if (role !== 'kitchen') {
            await page.getByTestId(`tab-${tab}`).click();
            await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
          }
          await expect(page.getByTestId('workspace-active-screen')).toBeVisible();
          await page.waitForLoadState('networkidle');
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
          expect(errors, `Unexpected error while visiting ${role}/${tab}`).toEqual([]);
          if (role === 'admin' && tab === 'audit' && viewport.width <= 393) {
            const actor = page.locator('[data-testid^="audit-actor-"]').first();
            await expect(actor).toBeVisible();
            expect(await actor.evaluate(actorFitsCard)).toBe(true);
          }
          if (process.env.PLAYWRIGHT_AUDIT_SCREENSHOTS === '1') {
            await page.screenshot({ path: testInfo.outputPath(`${role}-${tab}-${viewport.width}.png`), animations: 'disabled' });
          }
        });
      }
    });
  }
}

for (const width of [320, 393]) {
  test(`long audit actor remains readable inside its card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.route('**/api/audit?*', route => route.fulfill({ json: { data: {
      logs: [{ id: 999001, action: 'USER_LOCKED', targetType: 'User', targetId: 9, actorId: 5,
        actorName: 'Người quản lý ca sáng có tên rất dài', createdAt: '2026-12-25T02:00:00.000Z' }],
      total: 1, page: 1, totalPages: 1
    } } }));
    await page.goto('/');
    await page.getByTestId('demo-btn-admin').click();
    await page.getByTestId('tab-audit').click();
    const actor = page.getByTestId('audit-actor-999001');
    await expect(actor).toContainText('Người quản lý ca sáng có tên rất dài');
    expect(await actor.evaluate(actorFitsCard)).toBe(true);
  });
}
