import { expect, test, type Page } from '@playwright/test';

test.use({ timezoneId: 'UTC' });

const stamp = '2026-12-23T18:30:00.000Z';
const headers = { 'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS' };
const cashier = {id:42,role:'CASHIER',username:'cashier',name:'Thu ngân mẫu'};
const account = {id:2,name:'Két thu ngân',code:'CASH',type:'CASH',isActive:true,isDefault:true,openingBalance:0,openingAt:stamp};
const voucher = {id:1003,code:'PT-TM-03',status:'POSTED',direction:'RECEIPT',sourceType:'ORDER_PAYMENT',sourceTransactionId:202,sourceCode:'MÃ KHÔNG DÙNG ĐỂ LIÊN KẾT',
  amount:300000,occurredAt:stamp,updatedAt:stamp,accountId:account.id,account,categoryId:3,paymentMethod:'CASH',drawerShiftId:22,note:'Tiền mặt từ hóa đơn mẫu'};
const manual = {...voucher,id:1004,code:'PT-TAY',drawerShiftId:null,sourceType:'MANUAL',sourceTransactionId:null,sourceInvoiceNumber:'HD-KIEM-09'};
const list = {items:[voucher,manual],page:1,pageSize:25,balanceSummary:{openingBalance:50000,closingBalance:350000,accountCount:1,from:null,to:null},filteredSummary:{rowCount:2,totalReceipts:300000,totalPayments:0,netMovement:300000}};
const totals = {invoiceAmount:500000,directReceived:300000,depositApplied:200000,refundDue:0,refunded:0,netReceived:500000,outstanding:0};
const invoice = {id:9,code:'HD-KIEM-09',status:'COMPLETED',paymentStatus:'PAID',paymentMethod:'CASH',orderType:'DINE_IN',tableNumber:2,totalGoods:500000,finalAmount:500000,paidAmount:500000,totalAfterDiscount:500000,
  vatAmount:0,discountAmount:0,deliveryFee:0,createdAt:stamp,itemCount:1,items:[{id:1,menuItemId:1,sku:'COMBO',menuItemName:'Suất ăn mẫu',quantity:1,unitPrice:500000,subtotal:500000,selectedModifiers:null}],
  reconciliation:{totals,issues:[],entries:[{id:201,kind:'DEPOSIT_RECEIVED',amount:200000,occurredAt:stamp,paymentMethod:'BANK_TRANSFER',status:'CONFIRMED',reservationCode:'DB-02',voucher:{id:1002,code:'PT-CK-02'}},
    {id:202,kind:'PAYMENT',amount:300000,occurredAt:stamp,paymentMethod:'CASH',status:'CONFIRMED',reservationCode:null,voucher:{id:voucher.id,code:voucher.code}},
    {id:202,kind:'DEPOSIT_APPLIED',amount:200000,occurredAt:stamp,paymentMethod:null,status:'APPLIED',reservationCode:'DB-02',voucher:null}]}};
const shift = {id:22,accountId:2,openingFloat:50000,openedAt:stamp,openedBy:{id:42,name:'Thu ngân mẫu'},closedAt:null,closedBy:null,status:'OPEN',
  cashReceipts:300000,cashPayments:0,expectedCash:350000,countedCash:null,variance:null,varianceReason:null};

async function mockedStaff(page: Page, { returnChain = false, activeShift = shift, cashAccounts = [account] } = {}) {
  const writes:string[] = []; const reads:string[] = [];
  await page.addInitScript(() => {localStorage.setItem('@crispy_bite_custom_server_host','http://127.0.0.1:51793');});
  await page.routeWebSocket('**/socket.io/**',s=>s.close());await page.route('**/socket.io/**',r=>r.abort());
  await page.route('**/api/**',async r=>{
    const req=r.request();const url=new URL(req.url());const path=url.pathname;const send=(data:unknown)=>r.fulfill({headers,json:{data}});
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(path==='/api/auth/login')return send({token:'mock-staff-only',user:cashier});
    if(req.method()!=='GET'){writes.push(path);return r.abort();}
    reads.push(path);
    if(path==='/api/menu')return send({categories:[]});if(path==='/api/tables')return send({tables:[]});
    if(path.endsWith('/assignees'))return send({assignees:[],safeDefaultEmployeeId:null});
    if(path==='/api/orders/invoices')return send({items:[invoice],summary:{totalFinal:500000,totalPaid:500000},pagination:{page:1,totalPages:1,totalRows:1}});
    if(path==='/api/orders/invoices/9')return send({invoice: returnChain ? {...invoice,reconciliation:{...invoice.reconciliation,entries:[{id:91, kind:'SALES_REFUND',amount:50000,occurredAt:stamp,paymentMethod:'CASH',status:'COMPLETED',voucher:{id:1005,code:'PC-HOAN-91'}}]}} : invoice});
    if(path==='/api/orders/returns')return send({items:[],pagination:{page:1,totalPages:1,totalRows:0},summary:{totalRefunded:0,totalRefundDue:0}});
    if(path==='/api/orders/returns/91')return send({id:91,returnCode:'THD-91',orderId:9,sourceOrderCode:invoice.code,refundedAmount:50000,returnedAt:stamp,lines:[{id:911,menuItemName:'Suất ăn mẫu',menuItemSku:'SET',quantity:1,lineAmount:50000}],trace:{voucher:{id:1005,code:'PC-HOAN-91'},stockMovementCount:1}});
    if(path==='/api/cashbook/vouchers/1005')return send({...voucher,id:1005,code:'PC-HOAN-91',direction:'PAYMENT',sourceType:'SALES_RETURN_REFUND',amount:50000});
    if(path==='/api/cashbook/vouchers/1005/source')return send({orders:[{id:9,code:invoice.code}],salesReturn:{id:91,code:'THD-91'},reservation:null,reason:null});
    if(path==='/api/cashbook')return send(list);
    if(path==='/api/cashbook/settings')return send({activatedAt:stamp,activatedByUserId:42,categories:[],accounts:[...cashAccounts,{...account,id:3,code:'BANK',type:'BANK',name:'Tài khoản ngân hàng'}]});
    if(path==='/api/cashbook/vouchers/1003')return send(voucher);
    if(path==='/api/cashbook/vouchers/1003/source')return send({orders:[{id:9,code:invoice.code}],reservation:null,reason:null});
    if(path==='/api/cashbook/vouchers/1004/source')return send({orders:[],reservation:null,reason:'Phiếu thủ công, không có liên kết xác thực với hóa đơn.'});
    if(path==='/api/cashbook/drawer-shifts') {
      const items = url.searchParams.get('accountId') === String(activeShift.accountId) ? [activeShift] : [];
      return send({ items, page: 1, pageSize: 20, total: items.length });
    }
    if(path==='/api/cashbook/drawer-shifts/22')return send({shift:activeShift,vouchers:{items:[voucher],page:1,pageSize:25,total:1}});
    if(path==='/api/cashbook/reconciliation')return send({date:url.searchParams.get('date'),activatedAt:stamp,
      invoiceSummary:{...totals,invoiceCount:2,outstanding:null,unverifiedCount:1},issues:[{code:'MISSING_VOUCHER',message:'Thiếu phiếu cho một lần thu',orderId:9,voucherId:null,sourceTransactionId:207,sourceType:'ORDER_PAYMENT'}]});
    return send([]);
  });
  await page.goto('/local-preview');await page.getByTestId('demo-btn-cashier').click();
  await expect(page.getByTestId('workspace-active-screen')).toBeVisible();
  return {reads,writes};
}

test('cashier follows immutable invoice to receipt, back, and cash drawer without bank deposit double count',async({page})=>{
  const {reads,writes}=await mockedStaff(page);
  await page.getByTestId('tab-orders').click();await page.getByText(invoice.code,{exact:true}).click();
  await expect(page.getByText('Đối soát hóa đơn',{exact:true})).toBeVisible();
  await expect(page.getByText('Khấu trừ tiền đã cọc, không phát sinh lần thu mới.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Xem phiếu PT-TM-03',exact:true}).click();
  await expect(page.getByRole('button',{name:'Xem hóa đơn '+invoice.code,exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Xem hóa đơn '+invoice.code,exact:true}).click();
  await page.getByRole('button',{name:'Xem phiếu PT-TM-03',exact:true}).click();
  await page.getByRole('button',{name:'Xem phiên két #22',exact:true}).click();
  await expect(page.getByRole('tab', { name: 'Ca tiền mặt' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Phiên #22 · Đang mở',{exact:true})).toBeVisible();
  await expect(page.getByText('350.000 ₫',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Tài khoản ngân hàng',exact:true})).toHaveCount(0);
  await page.getByTestId('drawer-counted').fill('340000');
  await expect(page.getByTestId('drawer-close')).toBeDisabled();
  await page.getByTestId('drawer-variance-reason').fill('Chưa tìm được tiền lẻ');await expect(page.getByTestId('drawer-close')).toBeEnabled();
  await page.getByRole('button',{name:'Xem phiếu PT-TM-03',exact:true}).click();
  await expect(page.getByRole('tab', { name: 'Thu / Chi' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button',{name:'Xem hóa đơn '+invoice.code,exact:true})).toBeVisible();
  expect(reads).toContain('/api/orders/invoices/9');expect(reads).toContain('/api/cashbook/vouchers/1003');expect(reads).toContain('/api/cashbook/drawer-shifts/22');expect(writes).toEqual([]);
});

test('daily issues open original invoice; typed manual reference is never made clickable',async({page})=>{
  const {writes}=await mockedStaff(page);await page.getByTestId('tab-cashbook').click();
  await page.getByTestId('cashbook-voucher-1004').click();
  await expect(page.getByText('Phiếu thủ công, không có liên kết xác thực với hóa đơn.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Xem hóa đơn '+invoice.code,exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Đóng chi tiết phiếu',exact:true}).click();
  await page.getByRole('tab',{name:'Đối soát theo ngày',exact:true}).click();
  await expect(page.getByText('Thiếu phiếu cho một lần thu',{exact:true})).toBeVisible();
  await expect(page.getByText('Chưa đủ dữ liệu',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Xem hóa đơn #9',exact:true}).click();
  await expect(page.getByRole('button',{name:'Xem phiếu PT-TM-03',exact:true})).toBeVisible();
  expect(writes).toEqual([]);
});

test('cashier checks the open drawer and selects a Vietnam reconciliation date from the calendar', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-03-01T19:00:00.000Z'));
  const { reads, writes } = await mockedStaff(page);
  const commandBar = page.getByTestId('operation-command-bar');
  const cashbook = page.getByRole('tab', { name: 'Sổ quỹ', exact: true });
  const removedTab = page.getByRole('tab', { name: 'Ca thu ngân', exact: true });
  await expect(commandBar.getByText('Thu ngân', { exact: true })).toHaveCount(0);
  await expect(removedTab).toHaveCount(0);
  await expect(cashbook).toHaveCount(1);
  const viewport = page.viewportSize()!;
  if (viewport.width >= 1200) {
    await page.setViewportSize({ ...viewport, width: 1024 });
    await expect(commandBar.getByText('Thu ngân', { exact: true })).toHaveCount(0);
    await expect(removedTab).toHaveCount(0);
    await expect(cashbook).toHaveCount(1);
    await page.setViewportSize(viewport);
  }
  await cashbook.click();
  await expect(page.getByRole('tab', { name: 'Thu / Chi' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Lập phiếu' })).toBeVisible();
  await page.getByRole('tab', { name: 'Ca tiền mặt' }).click();
  await expect(page.getByRole('button', { name: 'Lập phiếu' })).toHaveCount(0);
  await expect(page.getByText('Ca đang mở', { exact: true })).toBeVisible();
  await expect(page.getByText('350.000 ₫', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kiểm đếm và chốt ca', exact: true }).click();
  await expect(page.getByText('350.000 ₫', { exact: true })).toBeVisible();
  await expect(page.getByTestId('drawer-close')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Tài khoản ngân hàng', exact: true })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Đối soát theo ngày', exact: true }).click();
  const date = page.getByTestId('reconciliation-date');
  await expect(date).toHaveAccessibleName('Ngày đối soát · 02/03/2026');
  await date.click();
  const calendar = page.getByTestId('date-picker-modal');
  await expect(calendar.getByRole('button', { name: 'Ngày 3', exact: true })).toBeDisabled();
  await calendar.getByRole('button', { name: 'Tháng trước', exact: true }).click();
  await expect(calendar.getByRole('button', { name: 'Ngày 29', exact: true })).toHaveCount(0);
  const request = page.waitForRequest(req => {
    const url = new URL(req.url());
    return req.method() === 'GET' && url.pathname === '/api/cashbook/reconciliation' && url.searchParams.get('date') === '2026-02-28';
  });
  await calendar.getByRole('button', { name: 'Ngày 28', exact: true }).click();
  await request;
  await expect(calendar).toHaveCount(0);
  await expect(date).toHaveAccessibleName('Ngày đối soát · 28/02/2026');
  await expect(page.getByText('Hóa đơn lập ngày 28/02/2026 (2)', { exact: true })).toBeVisible();
  expect(reads).toContain('/api/cashbook/drawer-shifts/22');
  expect(writes).toEqual([]);
});

test('POS opens the exact cash shift in Cashbook and both terminals update after open and close', async ({ page, context }) => {
  await page.goto('/');
  await page.getByTestId('input-username').fill('cashier');
  await page.getByTestId('input-password').fill(process.env.SEED_CASHIER_PASSWORD ?? 'cashier123');
  const login = page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/login' && response.request().method() === 'POST');
  await page.getByTestId('btn-login').click();
  const loginResponse = await login;
  expect(loginResponse.status(), 'Cashier seed account login').toBe(200);
  const shortcut = page.getByTestId('pos-cash-shift');
  await expect(shortcut).toHaveAccessibleName('Chưa mở ca tiền mặt · Mở ca');
  const observer = await context.newPage();
  await observer.goto('/');
  const remoteShortcut = observer.getByTestId('pos-cash-shift');
  await expect(remoteShortcut).toHaveAccessibleName('Chưa mở ca tiền mặt · Mở ca');

  await shortcut.click();
  await expect(page.getByRole('tab', { name: 'Ca tiền mặt' })).toHaveAttribute('aria-selected', 'true');
  const workspace = page.getByTestId('workspace-active-screen');
  await page.getByTestId('drawer-opening').fill('100000');
  await page.getByTestId('drawer-open').click();
  const opened = workspace.getByText(/^Phiên #\d+ · Đang mở$/);
  await expect(opened).toBeVisible();
  const openedLabel = await opened.innerText();
  const closedLabel = openedLabel.replace('Đang mở', 'Đã chốt');
  await expect(remoteShortcut).toHaveAccessibleName('Ca tiền mặt đang mở · Chốt ca');
  await page.getByTestId('tab-pos').click();
  await expect(shortcut).toHaveAccessibleName('Ca tiền mặt đang mở · Chốt ca');
  await shortcut.click();
  await expect(workspace.getByText(openedLabel, { exact: true })).toBeVisible();
  await expect(workspace.getByText('Tiền dự kiến trong két', { exact: true }).locator('..')).toContainText('100.000 ₫');
  await page.getByTestId('drawer-counted').fill('95000');
  await expect(page.getByTestId('drawer-close')).toBeDisabled();
  await page.getByTestId('drawer-variance-reason').fill('Thiếu tiền lẻ trong ca kiểm thử');
  await page.getByTestId('drawer-close').click();
  await expect(workspace.getByText(closedLabel, { exact: true })).toBeVisible();
  await expect(remoteShortcut).toHaveAccessibleName('Chưa mở ca tiền mặt · Mở ca');

  await workspace.getByRole('button', { name: 'Về danh sách phiên', exact: true }).click();
  await workspace.getByRole('button', { name: closedLabel, exact: true }).click();
  await expect(workspace.getByText('Đã đếm thực tế', { exact: true }).locator('..')).toContainText('95.000 ₫');
  await expect(workspace.getByText('Chênh lệch (thực đếm − dự kiến)', { exact: true }).locator('..')).toContainText('-5.000 ₫');
  await expect(workspace.getByText('Lý do: Thiếu tiền lẻ trong ca kiểm thử', { exact: true })).toBeVisible();
  await expect(page.getByTestId('drawer-close')).toHaveCount(0);
  await observer.close();
});

test('POS opens another cashier’s shift for viewing only', async ({ page }) => {
  const { writes } = await mockedStaff(page, { activeShift: { ...shift, openedBy: { id: 9, name: 'Thu ngân khác' } } });
  const shortcut = page.getByTestId('pos-cash-shift');
  await expect(shortcut).toHaveAccessibleName('Ca tiền mặt đang mở · Xem ca');
  await shortcut.click();
  await expect(page.getByText('Phiên #22 · Đang mở', { exact: true })).toBeVisible();
  await expect(page.getByText('Chỉ người mở phiên hoặc quản trị viên được chốt.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('drawer-counted')).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('POS asks the cashier to select a cash account when none is the default', async ({ page }) => {
  const { reads, writes } = await mockedStaff(page, { cashAccounts: [
    { ...account, isDefault: false },
    { ...account, id: 4, code: 'CASH-2', name: 'Quỹ quầy phụ', isDefault: false }
  ] });
  const shortcut = page.getByTestId('pos-cash-shift');
  await expect(shortcut).toHaveAccessibleName('Ca tiền mặt · Chọn quỹ');
  await shortcut.click();
  await expect(page.getByRole('tab', { name: 'Ca tiền mặt' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Chọn quỹ tiền mặt', { exact: true })).toBeVisible();
  await expect(page.getByTestId('drawer-open')).toHaveCount(0);
  expect(reads).not.toContain('/api/cashbook/drawer-shifts');
  await page.getByRole('button', { name: 'Quỹ quầy phụ' }).click();
  await expect(page.getByTestId('drawer-open')).toBeVisible();
  expect(reads).toContain('/api/cashbook/drawer-shifts');
  expect(writes).toEqual([]);
});

test('return trace opens exact return, refund voucher and invoice by distinct IDs without writing',async({page})=>{
  const {reads,writes}=await mockedStaff(page,{returnChain:true});
  await page.getByTestId('tab-orders').click();await page.getByText(invoice.code,{exact:true}).click();
  await page.getByRole('button',{name:'Xem phiếu trả hàng #91',exact:true}).click();
  await expect(page.getByText('Đã ghi nhận 1 bút toán hoàn nguyên liệu.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Xem phiếu chi PC-HOAN-91',exact:true}).click();
  await page.getByRole('button',{name:'Xem phiếu trả hàng THD-91',exact:true}).click();
  await page.getByRole('button',{name:'Xem hóa đơn '+invoice.code,exact:true}).click();
  await expect(page.getByRole('button',{name:'Xem phiếu trả hàng #91',exact:true})).toBeVisible();
  expect(reads).toEqual(expect.arrayContaining(['/api/orders/returns/91','/api/cashbook/vouchers/1005/source','/api/orders/invoices/9']));
  expect(writes).toEqual([]);
});
