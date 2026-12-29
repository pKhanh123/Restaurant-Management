import { expect, test, type Locator } from '@playwright/test';

// Layout tests must never create or edit business records.
async function reachable(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await expect.poll(() => control.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const visible = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    return bounds.left >= -1 && bounds.right <= innerWidth + 1 && bounds.top >= -1 &&
      bounds.bottom <= innerHeight + 1 && visible !== null && element.contains(visible);
  })).toBe(true);
}

for (const { width, height } of [{ width: 320, height: 490 }, { width: 393, height: 620 }]) {
  test(`admin forms retain usable controls at ${width}×${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const writes: string[] = [];
    await page.route(/\/api\//, async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (['GET', 'OPTIONS'].includes(request.method()) || path.includes('/auth/')) return route.continue();
      writes.push(path);
      return route.abort();
    });
    await page.goto('/');
    const local = process.env.CASHBOOK_LAYOUT_ADMIN_PASSWORD;
    if (local) {
      await page.getByTestId('input-username').fill('admin');
      await page.getByTestId('input-password').fill(local);
      await page.getByTestId('btn-login').click();
    } else await page.getByTestId('demo-btn-admin').click();
    const id = (name: string) => page.getByTestId(name);
    const role = (name: string, source: import('@playwright/test').Page | Locator = page) =>
      source.getByRole('button', { name, exact: true });
    await test.step('voucher',async()=>{await id('tab-vouchers').click(); await role('Tạo voucher').click(); const form=id('voucher-create-form'); await reachable(form.getByRole('textbox').first()); await form.getByRole('textbox').first().fill('DO-NOT-SAVE'); await reachable(role('Hủy')); await role('Hủy').click();});
    await test.step('customer',async()=>{await id('tab-customers').click(); await role('Khách hàng mới').click();const form=id('customer-form'); await reachable(form.getByRole('textbox',{name:'Tên khách hàng *',exact:true}));await role('Đóng',form).click();});
    await test.step('customer group',async()=>{if (width < 720)await role('Mở bộ lọc').click(); await role('Tạo mới').click(); const form=id('customer-group-form'); await reachable(form.getByRole('textbox',{name:'Tên nhóm *',exact:true})); await reachable(role('Đóng',form));await role('Đóng',form).click();});
    await test.step('accounts',async()=>{await id('tab-employees').click();await id('employee-workspace-accounts').click();await role('Cấp tài khoản').click();await reachable(page.getByLabel('Tên đăng nhập',{exact:true}));await reachable(role('Đóng form tài khoản'));await role('Đóng form tài khoản').click();});
    await test.step('employee/department',async()=>{await id('employee-workspace-directory').click();await id('employee-add').click();await reachable(id('employee-name'));await id('employee-section-work').click();await id('employee-form-department-filter').click();await reachable(id('employee-form-department-new-name'));await role('Bỏ qua').click();});
    await test.step('holiday',async()=>{await id('employee-workspace-settings').click();await id('settings-nav-calendar').click();await id('holiday-add').click();await reachable(id('holiday-start')); await reachable(id('holiday-end')); await reachable(id('holiday-save'));await page.screenshot({path:info.outputPath('employee-holiday-controls.png')}); await id('employee-holiday-form').getByText('Bỏ qua',{exact:true}).click();});
    await test.step('menu item',async()=>{await id('tab-menu').click();await id('admin-btn-add-item').click();await reachable(role('Đóng biểu mẫu')); await role('Đóng biểu mẫu').click();});
    await test.step('bulk price formula', async () => {
      await id('tab-pricing').click();
      const selectAll = id('price-select-all');
      await reachable(selectAll);
      await selectAll.click();
      await role('Công thức').click();
      const form = id('bulk-price-form');
      await reachable(form.getByRole('textbox'));
      await reachable(role('Hủy', form));
      await role('Hủy', form).click();
    });
    expect(writes).toEqual([]);
  });
}
