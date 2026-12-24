import {expect,test} from '@playwright/test';
const api=process.env.PRICING_SNAPSHOT_FIXTURE_API,password=process.env.PRICING_SNAPSHOT_FIXTURE_PASSWORD;
if(api&&password){
  const origin=new URL(api).origin;
  if(new URL(origin).hostname!=='127.0.0.1'||new URL(origin).port!=='45147')throw Error('Only the isolated pricing QA endpoint is supported.');
  test('invoice shows recorded conditions and effective prices after admin changes settings',async({page})=>{
    const writes:string[]=[];
    await page.addInitScript(host=>localStorage.setItem('@crispy_bite_custom_server_host',host),origin);
    await page.route('**/api/**',async r=>{
      const req=r.request(),url=new URL(req.url());if(url.origin!==origin||(!['GET','OPTIONS'].includes(req.method())&&url.pathname!=='/api/auth/login')){
        writes.push(req.method()+' '+url.pathname);return r.abort();
      }
      return r.continue();
    });
    await page.goto(origin);
    await page.getByTestId('input-username').fill('price-fixture-admin');
    await page.getByTestId('input-password').fill(password);
    const logged=page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.request().method()==='POST');
    await page.getByTestId('btn-login').click();
    const a=await logged;expect(a.ok()).toBe(true);
    const {data:{token}}=await a.json();
    const res=await page.request.get(origin+'/api/orders/invoices',{headers:{Authorization:'Bearer '+token}});expect(res.ok()).toBe(true);
    const rows=(await res.json()).data.items as Array<{code:string;finalAmount:number}>;
    const row=rows.find(x=>x.finalAmount===97200);expect(row).toBeTruthy();
    await page.getByTestId('tab-orders').click();await page.getByText(row!.code,{exact:true}).click();
    await expect(page.getByText('Giá và ưu đãi lúc đặt',{exact:true})).toBeVisible();
    await expect(page.getByText(/Ưu đãi ban đầu.+Giảm 20%.+90.000.+15.000/)).toBeVisible();
    await expect(page.getByText('VAT (8%) sau giảm giá',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Xem giá theo từng món',exact:true}).click();
    await expect(page.getByText(/Bảng thành viên.+85.000/)).toBeVisible();
    await expect(page.getByText(/Thêm trứng.+5.000/)).toBeVisible();
    await expect(page.getByText(/Giá chung đã lưu.+15.000/)).toBeVisible();
    expect(writes).toEqual([]);
  });
}
