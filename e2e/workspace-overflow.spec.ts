import { expect, test, type Locator, type Page } from '@playwright/test';

const screen = (page: Page) => page.getByTestId('workspace-active-screen');

async function targetInWorkspace(target: Locator, needsPointer = true) {
  return target.evaluate((element, needsPointer) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const workspace = element.closest('[data-testid="workspace-active-screen"]')!.getBoundingClientRect();
    if (left < workspace.left || right > workspace.right || top < workspace.top || bottom > workspace.bottom) return false;
    return !needsPointer || element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
  }, needsPointer);
}

async function scrollToPager(page: Page, target: Locator, needsPointer = true) {
  const viewport = (await screen(page).boundingBox())!;
  await page.mouse.move(viewport.x + viewport.width - 24, viewport.y + viewport.height / 2);
  await expect.poll(async () => {
    if (await targetInWorkspace(target, needsPointer)) return true;
    await page.mouse.wheel(0, 130);
    return false;
  }, { message: 'Pager should be reachable by scrolling the workspace, not hidden behind navigation' }).toBe(true);
}

for (const role of ['admin', 'cashier'] as const) {
  test(`cashbook actions fit and open on a short phone for ${role}`, async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 620 });
    await page.route('**/api/cashbook/settings', route =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { data: { activatedAt: '2026-01-01T00:00:00Z', accounts: [], categories: [] } } })
        : route.fallback());
    await page.goto('/');
    await page.getByTestId(`demo-btn-${role}`).click();
    await page.getByTestId('tab-cashbook').click();

    const settings = screen(page).getByRole('button', { name: 'Cấu hình', exact: true });
    if (role === 'admin') {
      await expect.poll(() => targetInWorkspace(settings)).toBe(true);
      await settings.click();
      await expect(page.getByText('Cấu hình Sổ quỹ', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect(page.getByText('Cấu hình Sổ quỹ', { exact: true })).toBeHidden();
    } else {
      await expect(settings).toHaveCount(0);
    }

    const compose = screen(page).getByRole('button', { name: 'Lập phiếu', exact: true });
    await expect(compose).toBeEnabled();
    await expect.poll(() => targetInWorkspace(compose)).toBe(true);
    await compose.click();
    await expect(page.getByRole('button', { name: 'Ghi sổ', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Ghi sổ', exact: true })).toBeHidden();
  });
}

test('employee directory remains pageable below open filters on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 620 });
  await page.route(/\/api\/employees\?/, route => {
    const currentPage = Number(new URL(route.request().url()).searchParams.get('page') || 1);
    return route.fulfill({ json: { data: {
      items: [{ id: currentPage, code: `NV0${currentPage}`, attendanceCode: `CC0${currentPage}`, name: `Nhân viên mẫu ${currentPage}`, phone: '', nationalId: null, department: null, jobTitle: null, debtAdvance: null, note: null, status: 'WORKING' }],
      pagination: { page: currentPage, pageSize: 30, totalRows: 31, totalPages: 2 },
      summary: { totalCount: 31, workingCount: 31, resignedCount: 0 }
    } } });
  });
  await page.goto('/');
  await page.getByTestId('demo-btn-admin').click();
  await page.getByTestId('tab-employees').click();
  await expect(page.getByTestId('employee-row-1')).toBeVisible();
  await page.getByTestId('employee-filters-toggle').click();
  await expect(page.getByTestId('employee-filter-panel')).toBeVisible();

  const next = screen(page).getByRole('button', { name: 'Sau', exact: true });
  await expect(next).toBeEnabled();
  await scrollToPager(page, next);
  await next.click();
  await expect(page.getByTestId('employee-row-2')).toBeAttached();
  await expect(screen(page).getByText('Trang 2 / 2 · 31 nhân viên', { exact: true })).toBeVisible();
});

for (const viewport of [{ width: 393, height: 720 }, { width: 1024, height: 670 }]) {
  test(`schedule next page is reachable at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route(/\/api\/employee-schedules\/week\?/, route => {
      const params = new URL(route.request().url()).searchParams;
      const currentPage = Number(params.get('page') || 1);
      const empty = params.get('search') === 'E2E-empty';
      return route.fulfill({ json: { data: {
        weekStart: params.get('weekStart'), weekEnd: params.get('weekStart'), calendarDays: [],
        employees: empty ? [] : [{ id: currentPage, code: `NV0${currentPage}`, name: `Nhân viên mẫu ${currentPage}`, status: 'WORKING', department: null, jobTitle: null, occurrences: [], compensation: { amount: null, status: 'COMPENSATION_NOT_CONFIGURED' } }],
        pagination: { page: currentPage, pageSize: 50, totalRows: empty ? 0 : 51, totalPages: empty ? 0 : 2 }
      } } });
    });
    await page.goto('/');
    await page.getByTestId('demo-btn-admin').click();
    await page.getByTestId('tab-employees').click();
    await page.getByTestId('employee-workspace-schedule').click();
    await expect(page.getByTestId('schedule-employee-name-1')).toBeAttached();

    const next = page.getByTestId('schedule-page-next');
    await expect(next).toBeEnabled();
    await scrollToPager(page, next);
    await next.click();
    await expect(page.getByTestId('schedule-employee-name-2')).toBeAttached();
    await expect(page.getByTestId('schedule-page-previous')).toBeEnabled();

    await page.getByTestId('schedule-search').fill('E2E-empty');
    await expect(page.getByTestId('schedule-empty')).toBeVisible();
    await expect(next).toBeDisabled();
    await scrollToPager(page, next, false);
  });
}
