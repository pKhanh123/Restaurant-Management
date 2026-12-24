import { expect, test, type Page } from '@playwright/test';

const day = '2026-12-24';
const time = day + 'T07:30:00.000Z';
const earlier = '2026-12-23T11:00:00.000Z';
const tags = {
  filter: 'mã đã áp dụng',
  draft: 'tìm nháp chưa áp dụng'
};
const invoice = { id: 7, code: 'HD-7', createdAt: earlier, paidAt: time, finalAmount: 120000,
  items: [{ id: 1, menuItemName: 'Món kiểm thử', quantity: 2, unitPrice: 60000 }] };
const returned = { id: 7, returnCode: 'TR-7', orderId: 17, sourceOrderCode: 'HD-17',
  returnedAt: day + 'T03:15:00.000Z', completedAt: time,
  refundedAmount: 25000, totalRefundDue: 30000 };
const cash = { id: 7, code: 'PT-7', occurredAt: time, direction: 'RECEIPT', amount: 100000,
  account: { name: 'Két kiểm thử' } };
const admin = { id: 1, role: 'ADMIN', username: 'admin', name: 'Admin kiểm thử' };
const dimensions = { occurredAt: time, customerId: null, customerName: 'Khách lẻ', creatorUserId: 2, creatorUserName: 'Người lập đơn',
  areaId: null, areaName: 'Chưa xác định', tableId: null, tableNumber: null, receiverEmployeeId: null, receiverEmployeeName: 'Chưa xác định',
  delivery: false, paymentMethods: ['CASH'], legacyPaymentMethodFallback: false };
const saleLine = { ...dimensions, recordType: 'INVOICE', orderId: 7, orderReturnId: null, documentCode: invoice.code,
  sourceOrderCode: invoice.code, amount: 120000, finalAmount: 120000, totalRefundDue: null,
  goodsAmount: 120000, discountAmount: 0, vatAmount: 0, deliveryFee: 0 };
const returnLine = { ...saleLine, recordType: 'SALES_RETURN', orderId: 17, orderReturnId: 7, documentCode: returned.returnCode, occurredAt: returned.returnedAt,
  sourceOrderCode: returned.sourceOrderCode, amount: -30000, finalAmount: null, totalRefundDue: 30000, goodsAmount: 0 };
const cashLine = { occurredAt: time, direction: 'RECEIPT', amount: 100000, sourceType: 'ORDER_PAYMENT', sourceTransactionId: 19,
  documentCode: cash.code, paymentMethod: 'CASH', customerId: null, customerName: null, creatorUserId: 2,
  creatorUserName: 'Thu ngân ghi tiền', accountId: 1, accountName: 'Két kiểm thử', categoryId: 1, categoryName: 'Bán hàng',
  externalReference: null, cashVoucherId: 7, reversalOfId: null, key: 'ORDER_PAYMENT:19', reconciliationStatus: 'RECONCILED', refundCompletedAt: null };
const refundLine = { ...cashLine, direction: 'PAYMENT', amount: -25000, sourceType: 'SALES_RETURN_REFUND', sourceTransactionId: 7,
  documentCode: 'PC-8', cashVoucherId: null, key: 'SALES_RETURN_REFUND:7', reconciliationStatus: 'UNRECONCILED', refundCompletedAt: time };
const cancelledLine = { ...dimensions, rowKey: 'CANCELLATION:7', cancellationId: 7, source: 'ITEM_CANCEL', sourceKey: 'CANCEL:7',
  dataQuality: 'RECORDED', orderId: 17, orderItemId: 9, menuItemId: 1, documentCode: 'HD-17',
  menuItemSku: 'MON-1', menuItemName: 'Món hủy', quantity: 2, unitPrice: 10000, lineAmount: 20000, reason: 'Khách đổi món',
  cancelledByUserId: 3, cancelledByUserName: 'Quản lý hủy', orderStatusSnapshot: 'PENDING',
  preparationStateSnapshot: 'NOT_STARTED', inventoryEffect: 'NONE', inventoryWasteId: null };
const summaries = {
  SALES: { completedInvoiceCount: 1, grossInvoiceValue: 120000, salesReturnValue: 30000, netInvoiceValue: 90000, goodsAmount: 120000,
    discountAmount: 0, vatAmount: 0, deliveryFee: 0 },
  CASHFLOW: { totalReceipts: 100000, totalPayments: 25000, netCashFlow: 75000, unreconciledCount: 1, byPaymentMethod: [], byAccount: [], byCategory: [], bySource: [] },
  CANCELLED_ITEMS: { cancelledOrderCount: 1, cancelledItemCount: 1, cancelledQuantity: 2, cancelledLineAmount: 20000, unrecognizedLineAmount: 20000,
    historicalFallbackRows: 0, byReason: [], byCancelledByUser: [], byPreparationState: [], byInventoryEffect: [] }
};

async function mockAdmin(page: Page) {
  const log: URL[] = [];
  const writes: string[] = [];
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  await page.addInitScript(() => { localStorage.setItem('@crispy_bite_custom_server_host', 'http://127.0.0.1:51691'); });
  await page.clock.setFixedTime(new Date(time));
  await page.routeWebSocket('**/socket.io/**', socket => socket.close());
  await page.route('**/socket.io/**', route => route.abort());
  await page.route('**/api/**', async route => {
    const method = route.request().method();
    const url = new URL(route.request().url());
    const path = url.pathname;
    const send = (data: unknown) => route.fulfill({ headers, json: { data } });
    if (method === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    if (path === '/api/auth/login') return send({ token: 'report-mock-only', user: admin });
    if (method !== 'GET') { writes.push(path); return route.abort(); }
    log.push(url);
    if (path === '/api/menu') return send({ categories: [] });
    if (path === '/api/tables') return send({ tables: [] });
    if (path === '/api/reports/end-of-day') {
      const concern = url.searchParams.get('concern') ?? 'SALES';
      const view = url.searchParams.get('view') ?? 'VERTICAL';
      const page = +(url.searchParams.get('page') ?? '1');
      const rows = concern === 'SALES' ? (page === 1 ? [saleLine] : [returnLine])
        : concern === 'CASHFLOW' ? [cashLine, refundLine] : concern === 'SUMMARY' ? [] : [cancelledLine];
      const summary = concern === 'SUMMARY' ? {
        sales: summaries.SALES, cashflow: summaries.CASHFLOW, cancellations: summaries.CANCELLED_ITEMS,
        goods: { saleItemCount: 0, soldMenuItemQuantity: 0, saleItemAmount: 0, inventoryEventCount: 0, stockInCost: 0,
          purchaseReturnCost: 0, autoDeductCost: 0, salesReturnCost: 0, netSalesCogs: 0, kitchenWasteCost: 0, manualAdjustmentCost: 0,
          voidRestoreCost: 0, inventoryQuantityByUnit: [] },
        estimatedContributionBeforeWaste: 90000, estimatedContributionAfterWaste: 90000
      } : summaries[concern as keyof typeof summaries];
      return send({
        metadata: { date: url.searchParams.get('date') ?? day, concern, view, timezone: 'Asia/Ho_Chi_Minh', asOf: time,
          generatedAt: time, from: '2026-12-23T17:00:00.000Z', to: '2026-12-24T17:00:00.000Z',
          operatingScope: { code: 'MAIN', name: 'Nhà hàng chính', locked: true } },
        hasData: true, rows,
        summary: { ...summary, invariantCounters: {} },
        pagination: { page, pageSize: +(url.searchParams.get('pageSize') ?? '50'), totalRows: concern === 'SUMMARY' ? 0 : concern === 'CANCELLED_ITEMS' ? 1 : 2,
          totalPages: concern === 'SUMMARY' ? 0 : concern === 'SALES' ? 2 : 1 }, filterOptions: {}
      });
    }
    if (path === '/api/orders/invoices/7') return send({ invoice });
    if (path === '/api/orders/invoices/17') return send({ invoice: { ...invoice, id: 17, code: returned.sourceOrderCode, paidAt: null } });
    if (path === '/api/orders/returns/7') return send(returned);
    if (path === '/api/cashbook/vouchers/7') return send(cash);
    if (path === '/api/audit') {
      const fields = url.searchParams;
      const id = +(fields.get('targetId') ?? '0');
      const type = fields.get('targetType');
      const typeMap = { Order: ['ORDER_VOIDED', 'Quản lý hủy'], OrderReturn: ['ORDER_RETURN_COMPLETED', 'Nhân viên hoàn tiền'],
        CashVoucher: ['CASHBOOK_VOUCHER_CREATED', 'Thu ngân ghi tiền'] } as const;
      const event = typeMap[type as keyof typeof typeMap];
      if (!event || !id) return route.fulfill({ headers, status: 400, json: {} });
      return send({ page: 1, totalPages: 1, total: 1,
        logs: [{ id: 1, targetType: type, targetId: id, action: event[0], actorName: event[1], actorId: 3, createdAt: time, metadata: {} }] });
    }
    return send([]);
  });
  await page.goto('/local-preview');
  await page.getByTestId('demo-btn-admin').click();
  await expect(page.getByTestId('reports-end-of-day-shell')).toBeVisible();
  return { log, writes };
}

test('Báo cáo: giữ bộ lọc và trang khi mở hóa đơn / hoàn hàng trùng ID rồi xem Nhật ký', async ({ page }) => {
  const { log, writes } = await mockAdmin(page);
  const search = page.getByTestId('filter-search').locator('input');
  await search.fill(tags.filter);
  await page.getByTestId('report-apply').click();
  await expect(page.getByTestId('report-drill-open')).toBeVisible();
  await search.fill(tags.draft);
  await page.getByTestId('report-drill-open').click();
  await expect(page.getByTestId('report-drill-total')).toContainText('90.000');
  await page.getByTestId('report-open-doc-invoice-7').click();
  await expect(page.getByTestId('report-document-title')).toHaveText('Hóa đơn / đơn hàng HD-7');
  await page.getByTestId('report-document-back').click();
  await page.getByTestId('report-next-page').click();
  await page.getByTestId('report-open-doc-return-7').click();
  await expect(page.getByTestId('report-document-title')).toHaveText('Phiếu trả TR-7');
  await expect(page.getByText('25.000 đ', { exact: true })).toBeVisible();
  await expect(page.getByText('Ngày phát sinh trả hàng (Bán hàng)', { exact: true })).toBeVisible();
  await expect(page.getByText('Hoàn tất phiếu trả (mốc hoàn tiền trong Thu chi)', { exact: true })).toBeVisible();
  await page.getByTestId('report-document-audit').click();
  await expect(page.getByText(/Nhân viên hoàn tiền/)).toBeVisible();
  await expect(page.getByText(/Quản lý hủy/)).toHaveCount(0);
  await page.getByTestId('report-document-back').click();
  await expect(page.getByTestId('report-open-doc-return-7')).toBeVisible();
  await page.getByTestId('report-drill-back').click();
  await expect(search).toHaveValue(tags.draft);
  const details = log.filter(url => url.pathname.endsWith('/end-of-day') && url.searchParams.get('view') === 'HORIZONTAL');
  expect(details.map(url => url.searchParams.get('page'))).toEqual(['1', '2']);
  expect(details.every(url => url.searchParams.get('search') === tags.filter && url.searchParams.get('date') === day)).toBe(true);
  expect(log.some(url => url.pathname === '/api/audit' && url.searchParams.get('targetType') === 'OrderReturn' && url.searchParams.get('targetId') === '7')).toBe(true);
  expect(writes).toEqual([]);
});

test('Báo cáo: tách tiền thực nhận; dòng hủy ghi đúng người hủy', async ({ page }) => {
  const { writes } = await mockAdmin(page);
  await page.getByTestId('concern-CASHFLOW').click();
  await page.getByTestId('report-apply').click();
  await page.getByTestId('report-drill-open').click();
  await expect(page.getByTestId('report-drill-total')).toContainText('Thu chi thuần: 75.000');
  await page.getByTestId('report-open-doc-voucher-7').click();
  await expect(page.getByTestId('report-document-title')).toHaveText('Phiếu thu PT-7');
  await page.getByTestId('report-document-back').click();
  await page.getByTestId('report-drill-back').click();
  await page.getByTestId('concern-CANCELLED_ITEMS').click();
  await page.getByTestId('report-apply').click();
  await page.getByTestId('report-drill-open').click();
  await expect(page.getByTestId('report-drill-total')).toContainText('Giá trị dòng hủy: 20.000');
  await expect(page.getByText(/Người hủy: Quản lý hủy/)).toBeVisible();
  await page.getByTestId('report-open-doc-invoice-17').click();
  await expect(page.getByTestId('report-document-title')).toHaveText('Hóa đơn / đơn hàng HD-17');
  expect(writes).toEqual([]);
});

test('Tổng hợp mở đúng nhóm Thu chi trong cùng ngày nhưng không thay bộ lọc Tổng hợp', async ({ page }) => {
  const { log, writes } = await mockAdmin(page);
  await page.getByTestId('concern-SUMMARY').click();
  await page.getByTestId('report-apply').click();
  await page.getByTestId('report-drill-CASHFLOW').click();
  await expect(page.getByTestId('report-drill-total')).toContainText('Thu chi thuần: 75.000');
  const detail = log.find(url => url.pathname.endsWith('/end-of-day') && url.searchParams.get('view') === 'HORIZONTAL');
  expect(detail?.searchParams.get('concern')).toBe('CASHFLOW');
  expect(detail?.searchParams.get('date')).toBe(day);
  await page.getByTestId('report-drill-back').click();
  await expect(page.getByText('Tổng hợp · Nhà hàng chính', { exact: true })).toBeVisible();
  await expect(page.getByTestId('report-drill-CASHFLOW')).toBeVisible();
  expect(writes).toEqual([]);
});