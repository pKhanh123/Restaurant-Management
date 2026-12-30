import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import * as XLSX from 'xlsx';

test.use({timezoneId:'UTC'});
async function signIn(page:Page){await page.goto('/');await page.getByTestId('demo-btn-admin').click();await page.getByTestId('tab-cashbook').click();}
async function apiSession(page:Page){
  const response=await page.request.post('/api/auth/login',{data:{username:'admin',password:process.env.SEED_ADMIN_PASSWORD||'admin123'}});
  expect(response.status()).toBe(200);return {Authorization:`Bearer ${(await response.json()).data.token}`};
}

test('ledger preserves a live draft, posts once, exports both formats and reverses with one linked voucher',async({page},info)=>{
  test.setTimeout(90000);const headers=await apiSession(page);
  const settings=(await(await page.request.get('/api/cashbook/settings',{headers})).json()).data;
  if(!settings.activatedAt){
    const activated=await page.request.post('/api/cashbook/activate',{headers,data:{accounts:settings.accounts.filter((a:{isActive:boolean})=>a.isActive).map((a:{id:number})=>({accountId:a.id,openingBalance:1000000,openingAt:new Date(Date.now()-86400000).toISOString()}))}});
    expect(activated.status(),await activated.text()).toBe(201);
  }
  const account=settings.accounts.find((a:{type:string;isActive:boolean})=>a.type==='CASH'&&a.isActive);
  const suffix=String(Date.now());const code=`QA_IN_${suffix}`;
  const categoryResponse=await page.request.post('/api/cashbook/categories',{headers,data:{code,name:'QA cashbook receipt',direction:'RECEIPT',affectsBusinessResultDefault:false}});
  expect(categoryResponse.status()).toBe(201);const category=(await categoryResponse.json()).data;
  const before=(await(await page.request.get(`/api/cashbook?accountIds=${account.id}`,{headers})).json()).data.balanceSummary.closingBalance;
  const note=`QA cashbook main ${suffix}`;
  await signIn(page);await page.getByRole('button',{name:'Lập phiếu',exact:true}).click();
  await page.getByLabel('Số tiền (VND)',{exact:true}).fill('1000');await page.getByLabel('Nội dung',{exact:true}).fill(note);
  await page.getByRole('button',{name:'Chọn danh mục',exact:true}).click();await page.getByRole('button',{name:`${category.name} · ${category.code}`,exact:true}).click();
  const reloaded=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/cashbook'&&r.request().method()==='GET');
  const remote=await page.request.post('/api/cashbook/vouchers',{headers:{...headers,'Idempotency-Key':`qa-live-${suffix}`},data:{direction:'RECEIPT',accountId:account.id,categoryId:category.id,paymentMethod:'CASH',amount:111,note:`QA unrelated ${suffix}`}});
  expect(remote.status(),await remote.text()).toBe(201);await reloaded;
  await expect(page.getByLabel('Số tiền (VND)',{exact:true})).toHaveValue('1000');await expect(page.getByLabel('Nội dung',{exact:true})).toHaveValue(note);
  const posted=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/cashbook/vouchers'&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Ghi sổ',exact:true}).click();const saved=await posted;expect(saved.status(),await saved.text()).toBe(201);const voucher=(await saved.json()).data;
  await expect(page.getByLabel('Số tiền (VND)',{exact:true})).toBeHidden();await page.getByLabel('Tìm phiếu / đối tượng / nội dung',{exact:true}).fill(note);
  await expect(page.getByTestId(`cashbook-voucher-${voucher.id}`)).toBeVisible();
  for(const [label,format] of [['CSV','csv'],['Xuất Excel','xlsx']] as const){
    const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:label,exact:true}).click();const download=await downloaded;
    expect(download.suggestedFilename()).toBe(`so-quy.${format}`);const file=info.outputPath(`cashbook.${format}`);await download.saveAs(file);
    const bytes=await readFile(file);if(format==='csv')expect(bytes.toString('utf8')).toContain(note);
    else expect(XLSX.utils.sheet_to_json(XLSX.read(bytes,{type:'buffer'}).Sheets['So quy'])).toEqual([expect.objectContaining({Số_tiền:1000,Nội_dung:note})]);
  }
  await page.getByTestId(`cashbook-voucher-${voucher.id}`).click();await page.getByRole('button',{name:'Hủy và tạo bút toán đảo',exact:true}).click();
  await page.getByLabel('Lý do hủy phiếu',{exact:true}).fill('QA reversal, no actual money');
  const reversed=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/cashbook/vouchers/${voucher.id}/cancel`);
  await page.getByRole('button',{name:'Xác nhận hủy phiếu',exact:true}).click();expect((await reversed).status()).toBe(200);
  await expect(page.getByLabel('Lý do hủy phiếu',{exact:true})).toBeHidden();
  const original=(await(await page.request.get(`/api/cashbook/vouchers/${voucher.id}`,{headers})).json()).data;
  expect(original.status).toBe('CANCELLED');expect(original.reversal.amount).toBe(1000);
  const after=(await(await page.request.get(`/api/cashbook?accountIds=${account.id}`,{headers})).json()).data.balanceSummary.closingBalance;
  expect(after).toBe(before+111);
  await expect(page.getByTestId(`cashbook-voucher-${voucher.id}`)).toContainText('Đã hủy');
  await page.getByTestId(`cashbook-voucher-${voucher.id}`).click({trial:true});
  await page.screenshot({path:info.outputPath('cashbook-reversal-complete.png'),fullPage:true});
});

test('cashbook date filters use a complete Vietnam day when the browser timezone is UTC',async({page})=>{
  await signIn(page);
  const requestFor=(key:string)=>page.waitForRequest(r=>new URL(r.url()).pathname==='/api/cashbook'&&new URL(r.url()).searchParams.has(key));
  const from=requestFor('from');await page.getByLabel('Từ ngày',{exact:true}).fill('2026-12-30');expect(new URL((await from).url()).searchParams.get('from')).toBe('2026-12-29T17:00:00.000Z');
  const to=requestFor('to');await page.getByLabel('Đến ngày',{exact:true}).fill('2026-12-30');expect(new URL((await to).url()).searchParams.get('to')).toBe('2026-12-30T16:59:59.999Z');
});

test('cashbook configuration shows errors inside a reachable short-screen modal',async({page},info)=>{
  await page.setViewportSize({width:320,height:490});await signIn(page);
  await page.route('**/api/cashbook/accounts',route=>route.request().method()==='POST'?route.fulfill({status:409,json:{error:{message:'QA duplicate account'}}}):route.continue());
  await page.getByRole('button',{name:'Cấu hình',exact:true}).click();await page.getByRole('button',{name:'Tạo tài khoản',exact:true}).click();
  const alert=page.getByRole('alert').filter({hasText:'QA duplicate account'}).last();await alert.scrollIntoViewIfNeeded();await expect(alert).toBeVisible();
  await page.getByRole('button',{name:'Đóng cấu hình Sổ quỹ',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('cashbook-settings-error.png')});
  await page.getByRole('button',{name:'Đóng cấu hình Sổ quỹ',exact:true}).click();await expect(page.getByLabel('Mã tài khoản',{exact:true})).toBeHidden();
});

test('manual voucher interprets an edited occurrence as Vietnam time in a UTC browser',async({page})=>{
  await page.route('**/api/cashbook/settings',route=>route.fulfill({json:{data:{activatedAt:'2025-01-01T00:00:00Z',accounts:[
    {id:1,code:'QA-CASH',name:'QA cash',type:'CASH',isDefault:true,isActive:true,openingBalance:0,openingAt:'2025-01-01T00:00:00Z'}
  ],categories:[{id:1,code:'QA-OTHER',name:'QA receipt',direction:'RECEIPT',isSystem:false,isActive:true,affectsBusinessResultDefault:false}]}}}));
  await page.route('**/api/cashbook/vouchers',route=>route.request().method()==='POST'?route.fulfill({status:409,json:{error:{message:'QA no write for timestamp inspection'}}}):route.continue());
  await signIn(page);await page.getByRole('button',{name:'Lập phiếu',exact:true}).click();
  await page.getByLabel('Số tiền (VND)',{exact:true}).fill('1000');await page.getByRole('button',{name:'Chọn danh mục',exact:true}).click();
  await page.getByRole('button',{name:'QA receipt · QA-OTHER',exact:true}).click();
  await page.getByLabel('Thời điểm phát sinh',{exact:true}).fill('2026-01-01T15:30');await page.getByLabel('Lý do ghi nhận',{exact:true}).fill('QA timezone inspection');
  const posting=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/cashbook/vouchers'&&r.method()==='POST');
  await page.getByRole('button',{name:'Ghi sổ',exact:true}).click();expect((await posting).postDataJSON().occurredAt).toBe('2026-01-01T08:30:00.000Z');
});
