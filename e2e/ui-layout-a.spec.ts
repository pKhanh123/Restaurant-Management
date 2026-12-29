import { extendedTarget } from './fixtures/extended-target';
import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, role: 'cashier' | 'kitchen') {
  await page.goto('/local-preview');
  await page.getByTestId(`demo-btn-${role}`).click();
  await expect(page.getByTestId('operation-command-bar')).toBeVisible();
}
async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()!.width);
}

test('Layout A keeps cart access and KDS lanes reachable across viewport widths', async ({ browser, baseURL }, testInfo) => {
  test.skip(!extendedTarget(baseURL) && (process.env.PLAYWRIGHT_UI_A_TEST !== '1' || new URL(baseURL!).origin !== 'http://127.0.0.1:4017'),
    'Requires the isolated Layout A browser sandbox');
  test.setTimeout(110_000);
  const compact = testInfo.project.name === 'Mobile Layout';
  const sizes = compact ? [320, 390] : [768, 1024, 1440];
  const contexts = await Promise.all([
    browser.newContext({ baseURL, storageState: testInfo.project.use.storageState, viewport: { width: sizes[0], height: 900 } }),
    browser.newContext({ baseURL, storageState: testInfo.project.use.storageState, viewport: { width: sizes[0], height: 900 } }),
  ]);
  try {
    const [pos, kds] = await Promise.all(contexts.map(c => c.newPage()));
    await login(pos, 'cashier');
    await pos.getByTestId('pos-menu-search').fill('ga ran gion cay');
    const dish = pos.locator('[data-testid^="menu-item-"]').filter({ hasText: 'Gà Rán Giòn Cay (3 Miếng)' });
    await expect(dish).toHaveCount(1);
    await dish.click();
    await pos.getByTestId('btn-modal-add-to-cart').click();
    await login(kds, 'kitchen');
    for (const width of sizes) {
      await Promise.all([pos, kds].map(p => p.setViewportSize({ width, height: 900 })));
      if (width >= 900) {
        const catalog = pos.getByTestId('pos-catalog-pane');
        const cart = pos.getByTestId('pos-cart-summary');
        await expect(pos.getByTestId('pos-open-mobile-cart')).toBeHidden();
        await expect(catalog).toBeVisible();
        await expect(cart).toBeVisible();
        await expect.poll(async () => {
          const [catalogBox, cartBox] = await Promise.all([catalog.boundingBox(), cart.boundingBox()]);
          return !!catalogBox && !!cartBox && catalogBox.x + catalogBox.width <= cartBox.x + 2;
        }).toBe(true);
        await expect(pos.getByTestId('pos-cart-total')).not.toHaveText(/^(0\s*₫)?$/);
        await expect(kds.getByTestId('kds-board-wide')).toBeVisible();
        for (const lane of ['pending', 'preparing', 'ready']) {
          await expect(kds.getByTestId(`kds-lane-${lane}`)).toBeVisible();
        }
      } else {
        const showCart = pos.getByTestId('pos-open-mobile-cart');
        await expect(showCart).toBeVisible();
        await showCart.click();
        await expect(pos.getByTestId('pos-cart-summary')).toBeVisible();
        await expect(pos.getByTestId('btn-open-checkout')).toBeVisible();
        await pos.getByTestId('pos-return-to-menu').click();
        await expect(kds.getByTestId('kds-board-compact')).toBeVisible();
        await kds.getByTestId('kds-filter-preparing').click();
        await expect(kds.getByTestId('kds-board-compact')).toBeVisible();
        await kds.getByTestId('kds-filter-pending').click();
      }
      await Promise.all([noHorizontalOverflow(pos), noHorizontalOverflow(kds)]);
      for (const [surface,page] of [['pos',pos],['kds',kds]] as const) {
        await page.screenshot({ path: testInfo.outputPath(`${surface}-${width}.png`), animations: 'disabled' });
      }
    }
  } finally {
    await Promise.all(contexts.map(c => c.close()));
  }
});
