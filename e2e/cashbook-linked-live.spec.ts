import { expect, test, type Page } from '@playwright/test';

/** Opt-in for the isolated cash-trace MySQL fixture only; no default credentials,
 * no dev port. Reads use actual HTTP/API/DB, not intercepted responses.
 * Run the close smoke separately, exactly once, after the read smoke.
 */
const api = process.env.CASH_TRACE_FIXTURE_API;
const password = process.env.CASH_TRACE_FIXTURE_PASSWORD;
if (api && password) {
  const origin = new URL(api).origin;
  if (new URL(origin).hostname !== '127.0.0.1' || !new URL(origin).port || new URL(origin).port === '4000') throw new Error('Requires an isolated loopback API, not dev.');
  async function signIn(page:Page,allowClose=false) {
    const unexpected:string[] = [];
    await page.addInitScript(v=>localStorage.setItem('@crispy_bite_custom_server_host',v),origin);
    await page.route('**/api/**',async route=>{
      const req=route.request();const url=new URL(req.url());
      if(url.origin!==origin || (!['GET','OPTIONS'].includes(req.method()) && url.pathname!=='/api/auth/login' && !(allowClose && /^\/api\/cashbook\/drawer-shifts\/\d+\/close$/.test(url.pathname)))) {
        unexpected.push(req.method()+' '+url.pathname);return route.abort();
      }
      return route.continue();
    });
    await page.goto('/');
    await page.getByTestId('input-username').fill('recon-demo');await page.getByTestId('input-password').fill(password!);
    await page.getByTestId('btn-login').click();await expect(page.getByTestId('workspace-active-screen')).toBeVisible();return unexpected;
  }
  if (process.env.CASH_TRACE_CLOSE_FIXTURE !== '1') {
    test('real API: 500k bill → 300k cash receipt ↔ bill, bank deposit → booking, drawer and daily report',async({page})=>{
      const unexpected=await signIn(page);
      await page.getByTestId('tab-orders').click();await page.getByText('HD-TRACE-500',{exact:true}).click();
      await expect(page.getByText('Khấu trừ tiền đã cọc, không phát sinh lần thu mới.',{exact:true})).toBeVisible();
      const paid=page.getByText('Thanh toán hóa đơn · 300.000 ₫',{exact:true}).locator('..');
      await paid.getByRole('button',{name:/^Xem phiếu /}).click();
      await page.getByRole('button',{name:'Xem hóa đơn HD-TRACE-500',exact:true}).click();
      const bank=page.getByText('Đã nhận cọc đặt bàn · 200.000 ₫',{exact:true}).locator('..');
      await bank.getByRole('button',{name:/^Xem phiếu /}).click();
      await expect(page.getByRole('button',{name:/^Xem phiên két/})).toHaveCount(0);
      await page.getByRole('button',{name:'Xem đặt bàn DB-TRACE',exact:true}).click();
      await expect(page.getByRole('button',{name:'Đóng',exact:true}).first()).toBeVisible();
      await page.getByRole('button',{name:'Đóng',exact:true}).first().click();
      await page.getByTestId('tab-orders').click();await page.getByText('HD-TRACE-500',{exact:true}).click();
      await paid.getByRole('button',{name:/^Xem phiếu /}).click();
      await page.getByRole('button',{name:/^Xem phiên két #/}).click();
      await expect(page.getByText('Tiền dự kiến trong két',{exact:true}).locator('..')).toHaveText(/^Tiền dự kiến trong két\s*400[.]000\s*₫$/);
      await expect(page.getByText('Tiền mặt thu trong phiên',{exact:true}).locator('..')).toContainText(/300.000/);
      await page.getByRole('tab',{name:'Đối soát theo ngày',exact:true}).click();
      await expect(page.getByText('Thu trực tiếp',{exact:true}).locator('..')).toContainText(/300.000/);
      await expect(page.getByText('Cọc đã áp dụng',{exact:true}).locator('..')).toContainText(/200.000/);
      await expect(page.getByText('Còn phải thu',{exact:true}).locator('..')).toHaveText(/^Còn phải thu\s*0\s*₫$/);
      await expect(page.getByText('Không phát hiện chênh lệch trong phạm vi đã kiểm tra của ngày này.',{exact:true})).toBeVisible();
      expect(unexpected).toEqual([]);
    });
  } else {
    test('real API: close isolated fixture after count, lock snapshot and confirm actor',async({page})=>{
      const unexpected=await signIn(page,true);
      await page.getByTestId('tab-cashbook').click();await page.getByRole('tab',{name:'Ca tiền mặt',exact:true}).click();
      await page.getByRole('button',{name:'Kiểm đếm và chốt ca',exact:true}).click();
      await expect(page.getByText('Tiền dự kiến trong két',{exact:true}).locator('..')).toContainText(/400.000/);
      await page.getByTestId('drawer-counted').fill('400000');await page.getByTestId('drawer-close').click();
      await expect(page.getByText(/Phiên #\d+ · Đã chốt/)).toBeVisible();
      await expect(page.getByText('Đã đếm thực tế',{exact:true}).locator('..')).toContainText(/400.000/);
      await expect(page.getByText('Chênh lệch (thực đếm − dự kiến)',{exact:true}).locator('..')).toHaveText(/dự kiến\)\s*0\s*₫$/);
      await expect(page.getByText(/Chốt lúc .*Quản lý đối soát/)).toBeVisible();
      await expect(page.getByTestId('drawer-close')).toHaveCount(0);expect(unexpected).toEqual([]);
    });
  }
}
