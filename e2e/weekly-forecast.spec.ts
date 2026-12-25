import { extendedTarget } from './fixtures/extended-target';
import { expect, test } from '@playwright/test';

test('Admin sees all seven synthetic forecast days; employee roles cannot retrieve them', async ({ page, request, baseURL }) => {
  test.skip(!extendedTarget(baseURL) && process.env.PLAYWRIGHT_FORECAST_DEMO_TEST !== '1', 'Requires isolated, explicitly seeded forecast demo data');
  const origin = new URL(baseURL!).origin;
  await page.addInitScript(url => {
    if (window.location.origin === url) window.localStorage.setItem('@crispy_bite_custom_server_host', url);
  }, origin);
  await page.goto('/');
  const loggingIn = page.waitForResponse(response => response.url().endsWith('/api/auth/login') && response.request().method() === 'POST');
  await page.getByTestId('demo-btn-admin').click();
  expect((await loggingIn).status()).toBe(200);
  const weekly = page.waitForResponse(response => response.url().endsWith('/api/forecasting/weekly'));
  await page.getByTestId('reports-workspace-forecast').click();
  const result = await weekly;
  expect(result.status()).toBe(200);
  expect(result.headers()['cache-control']).toBe('no-store');
  const { data } = await result.json();
  expect(data).toMatchObject({ source: 'synthetic', model: 'same-weekday', status: 'ready', historyThrough: '2026-11-30' });
  expect(data.days).toEqual(['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06','2026-12-07']);
  expect(data.items).toHaveLength(7);
  await expect(page.getByTestId('forecast-screen')).toBeVisible();
  await expect(page.getByTestId('forecast-source')).toHaveText(/mô phỏng/i);
  for (const day of data.days) await expect(page.getByTestId(`forecast-day-${day}`).first()).toBeVisible();
  const sample = data.items[0];
  expect(sample.values).toHaveLength(7);
  expect(sample.values.every((value: unknown) => typeof value === 'number')).toBe(true);
  await expect(page.getByTestId(`forecast-cell-${sample.menuItemId}-${data.days[0]}`)).toHaveText(String(sample.values[0]));
  const comparisonUrl = '/api/forecasting/synthetic-comparison';
  const fetchComparison = page.waitForResponse(response => response.url().endsWith(comparisonUrl));
  await page.getByTestId('forecast-shadow-toggle').click();
  const comparison = await fetchComparison;
  expect(comparison.status()).toBe(200);
  expect(comparison.headers()['cache-control']).toBe('no-store');
  await expect(page.getByTestId('shadow-decision')).toContainText('6/8');
  await expect(page.getByTestId('shadow-decision')).toContainText('3,36');
  await expect(page.getByTestId('shadow-row-SYN-MENU-1')).toContainText('4,75');
  await expect(page.getByTestId('shadow-row-SYN-MENU-1')).toContainText('4,11');
  await page.getByTestId('shadow-day-2026-12-07').click();
  await expect(page.getByTestId('shadow-row-SYN-MENU-7')).toContainText('4,3');
  await expect(page.getByTestId('forecast-shadow-panel')).toContainText('Không dùng để lập phiếu nhập');
  expect((await request.get(comparisonUrl)).status()).toBe(401);
  expect((await request.get('/api/forecasting/weekly')).status()).toBe(401);
  for (const [username, password] of [['cashier', 'cashier123'], ['kitchen', 'kitchen123']]) {
    const login = await request.post('/api/auth/login', { data: { username, password } });
    expect(login.status()).toBe(200);
    const { data: { token } } = await login.json();
    expect((await request.get(comparisonUrl, { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(403);
    expect((await request.get('/api/forecasting/weekly', { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(403);
  }
});
