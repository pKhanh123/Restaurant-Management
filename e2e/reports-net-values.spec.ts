import { expect, test } from '@playwright/test';

test('sales dashboard separates invoice value, returns, net value and actual cash on a historical date', async ({ page }, testInfo) => {
  await page.route('**/api/reports/daily?*', route => {
    const date = new URL(route.request().url()).searchParams.get('date');
    return route.fulfill({ json: { data: { report: { date, totalOrders: 2, completedOrders: 2, cancelledOrders: 0,
      totalRevenue: 500000, salesReturnValue: 100000, netRevenue: 400000, averageOrderValue: 250000, averagePrepTimeSec: 420,
      topSellers: [], paymentBreakdown: { cash: { count: 1, total: 300000 }, bankTransfer: { count: 1, total: 200000 }, other: { count: 0, total: 0 } },
      cashDrawer: { orderReceipts: 280000, depositReceipts: 0, totalReceipts: 280000, totalPayments: 20000, netCashFlow: 260000 },
      profitSummary: { totalRevenue: 500000, totalCogs: 80000, grossProfit: 320000, grossMargin: 80 } } } } });
  });
  await page.goto('/');
  await page.getByTestId('demo-btn-admin').click();
  await page.getByTestId('reports-workspace-sales').click();
  const gross = page.getByTestId('kpi-revenue'), net = page.getByTestId('kpi-net-revenue');
  await expect(gross).toContainText('500.000');
  await expect(net).toContainText('Trả hàng trong ngày: 100.000');
  await expect(net).toContainText('Giá trị thuần: 400.000');
  await expect(page.getByTestId('daily-cash-drawer')).toContainText('260.000');
  await page.getByRole('button', { name: 'Ngày trước', exact: true }).click();
  await expect(page.getByText('Lịch sử · Chạm để đổi ngày', { exact: true })).toBeVisible();
  await expect(net).toContainText('400.000');
  await page.screenshot({ path: testInfo.outputPath('historical-report-net-values.png'), fullPage: true });
});
