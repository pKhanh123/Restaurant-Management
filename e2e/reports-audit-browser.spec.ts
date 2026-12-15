import { expect, test } from '@playwright/test';
import * as xlsx from 'xlsx';

const headers: Record<string, string[]> = {
  SALES: ['Giá trị hóa đơn (VND)'],
  CASHFLOW: ['Đối soát'],
  GOODS: ['Thành tiền món phục vụ (VND)'],
  CANCELLED_ITEMS: ['Giá trị phần hủy (VND)'],
  SUMMARY: ['Nhóm', 'Loại bản ghi', 'Chứng từ'],
};

test('Admin downloads a usable workbook for each report type and opens audit', async ({ page, request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const target = new URL(process.env.TEST_DATABASE_URL ?? 'mysql://invalid/');
  const releaseFixture = origin === 'http://127.0.0.1:4023' && target.protocol === 'mysql:' &&
    process.env.DATABASE_URL === process.env.TEST_DATABASE_URL &&
    target.pathname === '/crispy_bite_dot_operational_reports_test' && target.hostname === '127.0.0.1';
  test.skip(process.env.PLAYWRIGHT_REPORTS_CLEAN_TEST !== '1' || (origin !== 'http://127.0.0.1:4015' && !releaseFixture),
    'Only the isolated local report preview on 4015');
  test.setTimeout(120_000);
  const menu = await request.get('/api/menu');
  expect(menu.status()).toBe(200);
  const catalog = JSON.stringify(await menu.json());
  expect(catalog).toContain('Gà sốt tỏi (món mẫu báo cáo)');
  expect(catalog).not.toMatch(/"name":"(?:E2E|FSM)-[a-f0-9]{8}"/i);
  const sampleOrder = process.env.PLAYWRIGHT_REPORT_FIXTURE_ORDER;
  await page.goto('/local-preview');
  await expect(page.getByTestId('demo-btn-admin')).toBeVisible();
  await page.getByTestId('demo-btn-admin').click();
  await page.getByTestId('reports-workspace-end-of-day').click();
  for (const [concern, expected] of Object.entries(headers)) {
    await page.getByTestId(`concern-${concern}`).click();
    await page.getByTestId('report-apply').click();
    const ready=page.getByTestId('report-export');
    await expect(ready).toBeEnabled();
    const downloaded=page.waitForEvent('download');
    await ready.click();
    const file=await downloaded;
    expect(file.suggestedFilename()).toMatch(/\.xlsx$/i);
    const workbook=xlsx.readFile((await file.path())!);
    expect(workbook.SheetNames).toEqual(expect.arrayContaining(['Data','Summary','Metadata']));
    const rows=xlsx.utils.sheet_to_json<string[]>(workbook.Sheets.Data,{ header: 1 });
    expect(rows[0]).toEqual(expect.arrayContaining(expected));
    if (sampleOrder && concern !== 'SUMMARY') {
      const row = rows.slice(1).find(values => values.includes(sampleOrder));
      expect(row, concern + ' missing seeded fixture').toBeDefined();
      if (concern === 'SALES' || concern === 'CASHFLOW') expect(row).toContain(64800);
      if (concern === 'GOODS') expect(row).toContain(3);
      if (concern === 'CANCELLED_ITEMS') expect(row).toContain(2);
    }
    if(concern==='SUMMARY') expect(workbook.SheetNames).toEqual(expect.arrayContaining(['Bán hàng','Thu chi','Hàng hóa','Hủy món']));
  }
  await page.getByTestId('tab-audit').click();
  await expect(page.getByText('Nhật ký hệ thống', { exact: true })).toBeVisible();
  await expect(page.getByTestId('audit-filter-ACCOUNT')).toBeVisible();
  await page.getByTestId('audit-filter-ACCOUNT').click();
  await expect(page.getByText('Khóa tài khoản', { exact: true })).toBeVisible();
  await expect(page.getByText('Mở khóa tài khoản', { exact: true })).toBeVisible();
});
