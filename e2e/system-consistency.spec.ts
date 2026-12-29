import { expect, test } from '@playwright/test';

test('Admin provisions an account, changes its role and the employee changes their password',async({page},info)=>{
  test.setTimeout(70000);
  const username=`qa_cons_${Date.now()}_${info.project.name.startsWith('Mobile')?'m':'d'}`;
  const password='FixtureAccountPassword1!'; const nextPassword='FixtureAccountPassword2!';
  await page.goto('/');await page.getByTestId('demo-btn-admin').click();
  await page.getByTestId('tab-employees').click();await page.getByTestId('employee-workspace-accounts').click();
  await page.getByRole('button',{name:'Cấp tài khoản',exact:true}).click();
  await page.getByLabel('Tên đăng nhập',{exact:true}).fill(username);
  await page.getByLabel('Tên người dùng',{exact:true}).fill('QA account fixture');
  await page.getByLabel('Mật khẩu (ít nhất 12 ký tự)',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Bếp',exact:true}).click();
  const created=page.waitForResponse(response=>response.url().endsWith('/api/auth/accounts')&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Lưu tài khoản',exact:true}).click();expect((await created).status()).toBe(201);
  const login=await page.request.post('/api/auth/login',{data:{username,password}});expect(login.status()).toBe(200);
  const oldToken=(await login.json()).data.token;
  const accountAction=page.getByRole('button',{name:`Quyền / mật khẩu: ${username}`,exact:true});
  for(let index=0;index<5&&await accountAction.count()===0;index++){
    const next=page.getByRole('button',{name:'Trang sau',exact:true});
    if(!await next.isEnabled())break;
    const loaded=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/auth/accounts'&&response.request().method()==='GET');
    await next.click();await loaded;
  }
  await accountAction.click();
  await page.getByRole('button',{name:'Thu ngân',exact:true}).click();
  const updated=page.waitForResponse(response=>response.url().includes('/api/auth/accounts/')&&response.request().method()==='PATCH');
  await page.getByRole('button',{name:'Lưu tài khoản',exact:true}).click();expect((await updated).status()).toBe(200);
  expect((await page.request.get('/api/auth/me',{headers:{Authorization:`Bearer ${oldToken}`}})).status()).toBe(401);
  await expect(page.getByText('Đã lưu tài khoản. Các phiên cũ bị thu hồi khi đổi quyền hoặc mật khẩu.',{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath('account-role-complete.png')});
  await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
  await page.getByTestId('input-username').fill(username);await page.getByTestId('input-password').fill(password);await page.getByTestId('btn-login').click();
  await page.getByRole('button',{name:'Đổi mật khẩu',exact:true}).click();
  await page.getByLabel('Mật khẩu hiện tại',{exact:true}).fill(password);
  await page.getByLabel('Mật khẩu mới (ít nhất 12 ký tự)',{exact:true}).fill(nextPassword);
  await page.getByLabel('Xác nhận mật khẩu mới',{exact:true}).fill(nextPassword);
  await page.getByRole('button',{name:'Lưu mật khẩu',exact:true}).click();
  await expect(page.getByTestId('btn-login')).toBeVisible();
  expect((await page.request.post('/api/auth/login',{data:{username,password:nextPassword}})).status()).toBe(200);
  await page.screenshot({path:info.outputPath('account-password-complete.png'),fullPage:true});
});

test('Admin cancels a prepaid unserved order with one refund and visible stock decision',async({page},info)=>{
  test.setTimeout(60000);
  const login=await page.request.post('/api/auth/login',{data:{username:'admin',password:process.env.SEED_ADMIN_PASSWORD||'admin123'}});
  expect(login.status()).toBe(200);const headers={Authorization:`Bearer ${(await login.json()).data.token}`};
  const settings=(await (await page.request.get('/api/cashbook/settings',{headers})).json()).data;
  if(!settings.activatedAt){
    const activated=await page.request.post('/api/cashbook/activate',{headers,data:{accounts:settings.accounts.filter((row:{isActive:boolean})=>row.isActive).map((row:{id:number})=>({accountId:row.id,openingBalance:0,openingAt:new Date(Date.now()-1000).toISOString()}))}});
    expect(activated.status(),await activated.text()).toBe(200);
  }
  const menu=(await (await page.request.get('/api/menu')).json()).data;
  const dish=menu.categories.flatMap((category:{menuItems:Array<{id:number;name:string;isAvailable:boolean}>})=>category.menuItems).find((item:{name:string;isAvailable:boolean})=>item.isAvailable&&item.name.includes('Pepsi'));
  expect(dish).toBeTruthy();
  const created=await page.request.post('/api/orders',{headers,data:{orderType:'TAKE_AWAY',items:[{menuItemId:dish.id,quantity:1,selectedModifiers:[]}]}});
  expect(created.status(),await created.text()).toBe(201);const order=(await created.json()).data.order;
  const paid=await page.request.post(`/api/orders/${order.id}/pay`,{headers,data:{paymentMethod:'CASH'}});expect(paid.status(),await paid.text()).toBe(200);
  await page.goto('/');await page.getByTestId('demo-btn-admin').click();await page.getByTestId('tab-orders').click();
  await page.getByRole('textbox',{name:'Tìm theo mã hóa đơn',exact:true}).fill(order.code);
  await page.getByRole('button').filter({hasText:order.code}).first().click();
  await page.getByRole('button',{name:'Dừng phục vụ và hoàn tiền',exact:true}).click();
  await page.getByLabel('Lý do hủy và hoàn tiền',{exact:true}).fill('QA fixture cancellation before service');
  await page.getByRole('button',{name:'Món còn dùng được — nhập lại',exact:true}).click();
  const returned=page.waitForResponse(response=>response.url().endsWith('/api/orders/returns')&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Xác nhận dừng phục vụ và hoàn tiền',exact:true}).click();
  const result=await returned;expect(result.status(),await result.text()).toBe(201);const data=(await result.json()).data;
  expect(data.refundedAmount).toBe(order.finalAmount);
  const detail=(await (await page.request.get(`/api/orders/invoices/${order.id}`,{headers})).json()).data.invoice;
  expect(detail.status).toBe('CANCELLED');
  await expect(page.getByRole('button',{name:'Xác nhận dừng phục vụ và hoàn tiền',exact:true})).toHaveCount(0);
  await expect(page.getByRole('alert').filter({hasText:`Đã dừng phục vụ ${order.code}`})).toBeVisible();
  await expect(page.getByRole('button',{name:'Đóng chi tiết hóa đơn',exact:true})).toBeHidden();
  const replay=await page.request.post('/api/orders/returns',{headers:{...headers,'Idempotency-Key':result.request().headers()['idempotency-key']},data:result.request().postDataJSON()});
  expect(replay.status()).toBe(201);expect((await replay.json()).data.id).toBe(data.id);
  await page.screenshot({path:info.outputPath('prepaid-cancel-complete.png'),fullPage:true});
});

test('planning source editor separates unverified data from an operational purchase plan',async({page},info)=>{
  await page.goto('/');await page.getByTestId('demo-btn-admin').click();await page.getByTestId('reports-workspace-forecast').click();
  await page.getByRole('button',{name:'Xem kế hoạch mua',exact:true}).click();
  await expect(page.getByTestId('procurement-plan-status')).toContainText('Chưa đủ dữ liệu');
  await page.getByRole('button',{name:'Xác nhận nguồn lập kế hoạch',exact:true}).click();
  await expect(page.getByLabel('Nguồn đối chiếu và ghi chú (ít nhất 10 ký tự)',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Lưu nguồn đã xác nhận',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'Xác nhận đủ lịch'})).toBeVisible();
  await page.screenshot({path:info.outputPath('planning-source-validation.png'),fullPage:true});
});
