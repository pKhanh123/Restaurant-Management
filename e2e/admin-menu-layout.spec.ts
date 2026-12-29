import { expect, test, type Locator } from '@playwright/test';

const dish = 'Pepsi Tươi Mát Lạnh';

function cells(row: Locator) {
  return row.evaluate(element => Array.from(element.children, child => {
    const { left, right } = child.getBoundingClientRect();
    return { left, right };
  }));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('demo-btn-admin').click();
  await page.getByTestId('tab-menu').click();
  await expect(page.getByRole('textbox', { name: 'Tìm món' })).toBeVisible();
});

test('keeps menu columns lined up and the table header in view while scrolling', async ({ page }) => {
  const table = page.getByTestId('admin-menu-table');
  const header = page.getByTestId('admin-menu-table-header');
  const firstRow = page.locator('[data-testid^="admin-menu-row-"]').first();

  for (const width of [1120, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    await expect(header).toBeVisible();
    await expect(firstRow).toBeVisible();
    const columnTitles = await cells(header);
    const columnValues = await cells(firstRow);
    expect(columnTitles).toHaveLength(8);
    expect(columnValues).toHaveLength(columnTitles.length);
    columnTitles.forEach((column, index) => {
      expect(Math.abs(column.left - columnValues[index].left)).toBeLessThan(1.5);
      expect(Math.abs(column.right - columnValues[index].right)).toBeLessThan(1.5);
      if (index > 0) expect(column.left - columnTitles[index - 1].right).toBeGreaterThanOrEqual(10);
    });
    expect(columnValues.at(-1)!.right).toBeLessThan(width);
  }

  const start = (await header.boundingBox())!.y;
  await table.evaluate(element => { element.scrollTop = 300; });
  await expect.poll(() => table.evaluate(element => element.scrollTop)).toBeGreaterThan(100);
  expect(Math.abs((await header.boundingBox())!.y - start)).toBeLessThan(2);

  await page.getByRole('textbox', { name: 'Tìm món' }).fill(dish);
  const matchingRows = page.locator('[data-testid^="admin-menu-row-"]');
  await expect(matchingRows).toHaveCount(1);
  const select = matchingRows.getByRole('checkbox', { name: `Chọn món ${dish}` });
  await select.click();
  await expect(select).toBeChecked();
  await select.click();
  await matchingRows.getByRole('button', { name: `Chỉnh sửa món ${dish}` }).click();
  await expect(page.getByRole('heading', { name: 'Chỉnh sửa món', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Đóng biểu mẫu' }).click();
});

test('gives the mobile cards space and keeps their filters and edit action reachable', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 851 });
  const cards = page.getByTestId('admin-menu-cards');
  await expect(cards).toBeVisible();
  await page.getByRole('button', { name: 'Mở thao tác thực đơn' }).click();
  await expect(page.getByTestId('admin-btn-import-menu')).toBeVisible();
  await expect(page.getByTestId('admin-btn-export-xlsx')).toBeVisible();
  await page.getByRole('button', { name: 'Thu gọn thao tác thực đơn' }).click();
  await page.getByRole('button', { name: 'Mở bộ lọc món' }).click();
  await expect(page.getByText('Loại thực đơn', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Thu gọn bộ lọc món' }).click();
  await expect(page.getByText('Loại thực đơn', { exact: true })).toBeHidden();
  await page.getByRole('textbox', { name: 'Tìm món' }).fill(dish);
  await expect(cards.getByText(dish, { exact: true })).toBeVisible();
  const edit = cards.getByRole('button', { name: 'Chỉnh sửa', exact: true });
  const toggle = cards.getByRole('switch');
  const [editBox, toggleBox] = await Promise.all([edit.boundingBox(), toggle.boundingBox()]);
  expect(toggleBox!.x - (editBox!.x + editBox!.width)).toBeGreaterThanOrEqual(12);
  expect(toggleBox!.x + toggleBox!.width).toBeLessThan(393);
  await edit.click();
  await expect(page.getByRole('heading', { name: 'Chỉnh sửa món', exact: true })).toBeVisible();
});
