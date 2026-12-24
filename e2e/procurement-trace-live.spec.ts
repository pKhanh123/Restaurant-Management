import {expect,test} from '@playwright/test';
// Opt-in for disposable procurement trace fixtures only, never the dev API.
const url=process.env.PROCUREMENT_TRACE_FIXTURE_URL;
const password=process.env.PROCUREMENT_TRACE_FIXTURE_PASSWORD;
if(url&&password){
  const origin=new URL(url).origin;
  if(new URL(origin).hostname!=='127.0.0.1'||!new URL(origin).port||new URL(origin).port==='4000')throw Error('Only an isolated loopback QA API is allowed.');
  test('admin follows receipts, standalone debt payments and supplier returns to their real sources without writes',async({page})=>{
    const writes:string[]=[];
    await page.addInitScript(host=>localStorage.setItem('@crispy_bite_custom_server_host',host),origin);
    await page.route('**/api/**',route=>{
      const r=route.request(),u=new URL(r.url());
      if(u.origin!==origin||(!['GET','OPTIONS'].includes(r.method())&&!(u.pathname==='/api/auth/login'&&r.method()==='POST'))){writes.push(u.pathname);return route.abort();}
      return route.continue();
    });
    await page.goto(origin);
    await page.getByTestId('input-username').fill('source-admin');await page.getByTestId('input-password').fill(password);
    const login=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login'&&r.request().method()==='POST');
    await page.getByTestId('btn-login').click();
    const data=(await (await login).json()).data;
    const resp=await page.request.get(origin+'/api/cashbook',{headers:{Authorization:'Bearer '+data.token}});
    expect(resp.ok()).toBe(true);const rows=(await resp.json()).data.items as Array<{id:number;code:string}>;
    async function pick(code:string){const id=rows.find(v=>v.code===code)?.id;expect(id).toBeTruthy();await page.getByTestId('tab-cashbook').click();await page.getByTestId('cashbook-voucher-'+id).click();}
    await expect(page.getByTestId('workspace-active-screen')).toBeVisible();
    await pick('QA-PURCHASE_RECEIPT_PAYMENT');
    await page.getByRole('button',{name:'Xem phiếu nhập PN-LINK-01',exact:true}).click();
    await expect(page.locator('input[value="PN-LINK-01"]')).toBeVisible();
    await page.getByRole('button',{name:'Xem chứng từ sổ quỹ',exact:true}).click();
    await expect(page.getByText('Còn theo phiếu: 85.000 ₫',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Xem phiếu đảo QA-PC-DAO',exact:true}).click();
    await expect(page.getByRole('button',{name:'Xem phiếu nhập PN-LINK-01',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Đóng chi tiết phiếu',exact:true}).click();
    await pick('QA-SUPPLIER_PAYMENT');
    await expect(page.getByText('Khoản trả công nợ chung, không phân bổ cho một phiếu nhập.',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:/^Xem phiếu nhập/})).toHaveCount(0);
    await page.getByRole('button',{name:'Xem nhà cung cấp NCC-LINK',exact:true}).click();
    await page.getByRole('button',{name:'Xem chứng từ sổ quỹ',exact:true}).click();
    await expect(page.getByText('Công nợ NCC còn lại: 75.000 ₫',{exact:true})).toBeVisible();
    await expect(page.getByText('Đã trả công nợ chung: 10.000 ₫',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Xem phiếu QA-PURCHASE_RETURN_REFUND',exact:true}).click();
    await page.getByRole('button',{name:'Xem phiếu trả NCC TN-LINK-01',exact:true}).click();
    await page.getByRole('button',{name:'Xem chứng từ sổ quỹ',exact:true}).click();
    await page.getByRole('button',{name:'Xem phiếu QA-PURCHASE_RETURN_REFUND',exact:true}).click();
    await expect(page.getByRole('button',{name:'Xem phiếu trả NCC TN-LINK-01',exact:true})).toBeVisible();
    expect(writes).toEqual([]);
  });
}
