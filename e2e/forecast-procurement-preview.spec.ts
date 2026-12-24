import { expect, test } from '@playwright/test';

test('Dự báo mô phỏng mở kế hoạch mua nhưng không tạo gợi ý hay chứng từ vận hành', async ({ page }) => {
  const writes: string[] = [];
  const previewCalls: string[] = [];
  const admin = { id: 1, role: 'ADMIN', username: 'admin', name: 'Admin kiểm thử' };
  const stamp = '2026-12-24T07:30:00.000Z';
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  await page.addInitScript(() => { localStorage.setItem('@crispy_bite_custom_server_host', 'http://127.0.0.1:51691'); });
  await page.routeWebSocket('**/socket.io/**', socket => socket.close());
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/**', async route => {
    const method = route.request().method();
    const url = new URL(route.request().url());
    const send = (data: unknown) => route.fulfill({ headers, json: { data } });
    if (method === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    if (url.pathname === '/api/auth/login') return send({ token: 'p2-read-only', user: admin });
    if (method !== 'GET') { writes.push(url.pathname); return route.abort(); }
    if (url.pathname === '/api/menu') return send({ categories: [] });
    if (url.pathname === '/api/tables') return send({ tables: [] });
    if (url.pathname === '/api/forecasting/weekly') return send({ source: 'synthetic', status: 'ready', model: 'same-weekday',
      generatedAt: stamp, days: ['2026-12-24', '2026-12-25', '2026-12-26'], historyDayStatus: ['observed-open', 'closed', 'missing'],
      items: [{ menuItemId: 7, name: 'SYN thử', values: [999, null, null] }] });
    if (url.pathname === '/api/forecasting/procurement-preview') {
      previewCalls.push(url.pathname);
      return send({ readOnly: true, status: 'blocked', asOf: stamp, items: [],
        sources: { forecast: 'not-connected', inbound: 'not-connected', leadTime: 'not-connected' },
        blockers: [
          { code: 'NO_OPERATIONAL_FORECAST', detail: 'Dự báo SYN chỉ dùng minh họa' },
          { code: 'INBOUND_UNKNOWN', detail: 'Phiếu nhập nháp không phải hàng đang về' },
          { code: 'LEAD_TIME_UNKNOWN', detail: 'Không tự mặc định số ngày giao' }
        ] });
    }
    return send([]);
  });
  await page.goto('/local-preview');
  await page.getByTestId('demo-btn-admin').click();
  await page.getByTestId('reports-workspace-forecast').click();
  await expect(page.getByTestId('forecast-cell-7-2026-12-24')).toHaveText('999');
  await expect(page.getByTestId('forecast-history-status-2026-12-25')).toContainText('đóng cửa');
  await expect(page.getByTestId('forecast-history-status-2026-12-26')).toContainText('thiếu dữ liệu');
  expect(previewCalls).toHaveLength(0);
  await page.getByTestId('forecast-procurement-toggle').click();
  const panel = page.getByTestId('procurement-preview');
  await expect(panel.getByTestId('procurement-plan-status')).toHaveText('Chưa đủ dữ liệu để đề xuất mua');
  await expect(panel.getByTestId('procurement-blocker-INBOUND_UNKNOWN')).toContainText('Phiếu nhập nháp không phải');
  await expect(panel.getByText('999', { exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: /duyệt|lập phiếu|tạo phiếu/i })).toHaveCount(0);
  expect(previewCalls).toHaveLength(1);
  expect(writes).toEqual([]);
});
