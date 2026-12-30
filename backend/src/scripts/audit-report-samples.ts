import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { prisma } from '../config/prisma';
import { operationalSampleTarget } from './operational-sample-config';
import { REPORT_SAMPLE_PREFIX as PREFIX, sampleTime, shiftSampleDate } from './report-sample-plan';
import { currentBusinessDate } from '../modules/reports/end-of-day/end-of-day.time';
import { ReportsService } from '../modules/reports/reports.service';
import { EndOfDayReportService } from '../modules/reports/end-of-day/end-of-day.service';
import { parseEndOfDayQuery } from '../modules/reports/end-of-day/end-of-day.schemas';

/** Independent arithmetic over source rows; no report adapter is used to construct expected totals. */
export async function auditReportSamples(outputDirectory?: string) {
  const target = operationalSampleTarget(process.env, 100);
  const [connected] = await prisma.$queryRaw<Array<{ name: string }>>`SELECT DATABASE() AS name`;
  if (connected.name !== target.database) throw new Error('Report audit target mismatch.');
  const manifest = await prisma.auditLog.findFirstOrThrow({ where: { action: 'REPORT_SAMPLES_COMPLETED', targetType: PREFIX } });
  const config = manifest.metadata as unknown as { from: string; to: string; options: { days: number; seed: number } };
  const orders = await prisma.order.findMany({ include: { returns: { where: { status: 'COMPLETED' } }, items: { include: { menuItem: { select: { sku: true, name: true } } } } } });
  const returns = await prisma.orderReturn.findMany({ where: { status: 'COMPLETED' } });
  const transactions = await prisma.inventoryTransaction.findMany({ include: { ingredient: { select: { sku: true, name: true, unit: true } } } });
  const vouchers = await prisma.cashVoucher.findMany({ where: { account: { code: { startsWith: PREFIX } } }, include: { account: { select: { code: true } } } });
  const ownOrders = orders.filter(row => row.code.startsWith(PREFIX)), orderIds = new Set(ownOrders.map(row => row.id));
  const ownReturns = returns.filter(row => orderIds.has(row.orderId));
  const ownInventory = transactions.filter(row => row.ingredient.sku.startsWith(PREFIX));
  const failures: string[] = [], check = (condition: boolean, message: string) => { if (!condition) failures.push(message); };
  const dayOf = (value: Date) => currentBusinessDate(value);
  for (const order of ownOrders) {
    check(order.createdAt <= (order.paidAt ?? order.cancelledAt ?? order.createdAt), `Lifecycle ${order.code}`);
    check(!order.preparingAt || !order.readyAt || order.preparingAt < order.readyAt, `Preparation ${order.code}`);
    check(!order.paidAt || order.paidAt <= new Date(), `Future payment ${order.code}`);
    check(order.totalAmount - order.discountAmount + order.vatAmount + order.deliveryFee === order.finalAmount, `Invoice arithmetic ${order.code}`);
    check(order.items.reduce((sum, item) => sum + item.subtotal, 0) === order.totalAmount, `Invoice lines ${order.code}`);
  }
  for (const ingredient of await prisma.ingredient.findMany({ where: { sku: { startsWith: PREFIX } } })) {
    let quantity = 0;
    for (const row of ownInventory.filter(row => row.ingredientId === ingredient.id).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id)) {
      quantity += row.quantity; check(quantity >= -0.000001, `Historical negative inventory ${ingredient.sku}`);
    }
    check(Math.abs(quantity - ingredient.currentStock) < 0.000001, `Inventory ledger ${ingredient.sku}`);
  }
  for (const account of await prisma.financialAccount.findMany({ where: { code: { startsWith: PREFIX } } })) {
    let balance = account.openingBalance;
    for (const voucher of vouchers.filter(row => row.accountId === account.id).sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id - b.id)) {
      check(voucher.occurredAt >= account.openingAt, `Voucher before account opening ${voucher.id}`);
      balance += voucher.direction === 'RECEIPT' ? voucher.amount : -voucher.amount;
      check(balance >= 0, `Historical negative balance ${account.code}`);
    }
  }
  const shifts = await prisma.cashDrawerShift.findMany({ where: { account: { code: { startsWith: PREFIX } } }, orderBy: { openedAt: 'asc' } });
  for (const shift of shifts) {
    const linked = vouchers.filter(row => row.drawerShiftId === shift.id);
    const receipts = linked.filter(row => row.direction === 'RECEIPT').reduce((sum, row) => sum + row.amount, 0);
    const payments = linked.filter(row => row.direction === 'PAYMENT').reduce((sum, row) => sum + row.amount, 0);
    check(shift.status === 'CLOSED' && shift.varianceAtClose === 0n && Number(shift.closingReceipts) === receipts && Number(shift.closingPayments) === payments, `Drawer arithmetic ${shift.id}`);
    check(linked.every(row => row.occurredAt >= shift.openedAt && row.occurredAt <= shift.closedAt!), `Drawer timestamps ${shift.id}`);
  }
  const rows = [];
  for (let offset = 0; offset < config.options.days; offset++) {
    const date = shiftSampleDate(config.from, offset), from = sampleTime(date, 0), to = sampleTime(date, 1440);
    const within = (value: Date | null) => value !== null && value >= from && value < to;
    const paid = orders.filter(row => row.paymentStatus === 'PAID' && (row.status !== 'CANCELLED' || row.returns.length > 0) && within(row.paidAt));
    const gross = paid.reduce((sum, row) => sum + row.finalAmount, 0);
    const returned = returns.filter(row => within(row.returnedAt)).reduce((sum, row) => sum + row.totalRefundDue, 0);
    const costs = transactions.filter(row => within(row.createdAt));
    const netCogs = costs.reduce((sum, row) => sum + (row.type === 'AUTO_DEDUCT' ? Math.abs(row.costAmount) : ['VOID_RESTORE', 'SALES_RETURN'].includes(row.type) ? -Math.abs(row.costAmount) : 0), 0);
    const waste = costs.filter(row => row.type === 'KITCHEN_WASTE').reduce((sum, row) => sum + Math.abs(row.costAmount), 0);
    const daily = (await ReportsService.getDailyReport(date)).report;
    check(daily.totalRevenue === gross && daily.salesReturnValue === returned && daily.netRevenue === gross - returned && daily.profitSummary.grossProfit === gross - returned - netCogs - waste, `Daily report source reconciliation ${date}`);
    // Sample end-of-day SQL summaries against full raw totals.
    if (offset % 15 === 0 || offset === config.options.days - 1) {
      const report = await new EndOfDayReportService().get(parseEndOfDayQuery({ date, concern: 'SUMMARY' }));
      const summary = report.summary as unknown as { sales: { grossInvoiceValue: number; salesReturnValue: number }; goods: { netSalesCogs: number }; estimatedContributionAfterWaste: number };
      check(summary.sales.grossInvoiceValue === gross && summary.sales.salesReturnValue === returned && summary.goods.netSalesCogs === netCogs && summary.estimatedContributionAfterWaste === daily.profitSummary.grossProfit, `End-of-day source reconciliation ${date}`);
      const cash = await new EndOfDayReportService().get(parseEndOfDayQuery({ date, concern: 'CASHFLOW', search: PREFIX }));
      const money = vouchers.filter(row => within(row.occurredAt));
      const receipts = money.filter(row => row.direction === 'RECEIPT').reduce((sum, row) => sum + row.amount, 0);
      const payments = money.filter(row => row.direction === 'PAYMENT').reduce((sum, row) => sum + row.amount, 0);
      check('totalReceipts' in cash.summary && cash.summary.totalReceipts === receipts && cash.summary.totalPayments === payments,
        `Cashflow source reconciliation ${date}: expected ${receipts}/${payments}, observed ${'totalReceipts' in cash.summary ? `${cash.summary.totalReceipts}/${cash.summary.totalPayments}` : 'missing summary'}`);
    }
    const samplePaid = ownOrders.filter(row => row.paymentStatus === 'PAID' && within(row.paidAt));
    const ownGross = samplePaid.reduce((sum, row) => sum + row.finalAmount, 0), ownReturned = ownReturns.filter(row => within(row.returnedAt)).reduce((sum, row) => sum + row.totalRefundDue, 0);
    const money = vouchers.filter(row => within(row.occurredAt));
    rows.push({ date, synthetic: true, createdOrders: ownOrders.filter(row => within(row.createdAt)).length, paidInvoices: samplePaid.length,
      grossInvoiceValue: ownGross, salesReturnValue: ownReturned, netInvoiceValue: ownGross - ownReturned,
      receipts: money.filter(row => row.direction === 'RECEIPT').reduce((sum, row) => sum + row.amount, 0),
      payments: money.filter(row => row.direction === 'PAYMENT').reduce((sum, row) => sum + row.amount, 0) });
    if (offset % 15 === 0) console.log(JSON.stringify({ phase: 'audit-report-samples', checkedDays: offset + 1, days: config.options.days }));
  }
  const result = { success: failures.length === 0, synthetic: true, from: config.from, to: config.to, seed: config.options.seed,
    counts: { days: rows.length, orders: ownOrders.length, returns: ownReturns.length, cashVouchers: vouchers.length, inventoryTransactions: ownInventory.length, drawerShifts: shifts.length },
    failures, daily: rows };
  if (outputDirectory) {
    fs.mkdirSync(outputDirectory, { recursive: true });
    fs.writeFileSync(path.join(outputDirectory, 'manifest.json'), JSON.stringify(result, null, 2));
    const workbook = XLSX.utils.book_new();
    const sheet = (name: string, values: object[]) => XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(values), name);
    sheet('Huong_dan', [{ description: 'DỮ LIỆU MÔ PHỎNG CHO ĐỒ ÁN — KHÔNG PHẢI DOANH SỐ THẬT', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND', randomSeed: config.options.seed,
      revenue: 'Hóa đơn: paidAt; trả hàng: returnedAt; dòng tiền: chứng từ xác nhận; giá vốn: ledger kho. Tiền và doanh thu khác nhau.' }]);
    sheet('Tong_hop_ngay', rows);
    sheet('Hoa_don', ownOrders.map(row => ({ code: row.code, type: row.orderType, status: row.status, paymentStatus: row.paymentStatus, paymentMethod: row.paymentMethod,
      createdAtVN: row.createdAt.toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }), paidAtVN: row.paidAt?.toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }),
      goods: row.totalAmount, discount: row.discountAmount, vat: row.vatAmount, deliveryFee: row.deliveryFee, finalAmount: row.finalAmount })));
    sheet('Chi_tiet_mon', ownOrders.flatMap(order => order.items.map(item => ({ orderCode: order.code, sku: item.menuItem.sku, name: item.menuItem.name, quantity: item.quantity, unitPrice: item.unitPrice, subtotal: item.subtotal }))));
    sheet('Tra_hang', ownReturns.map(row => ({ code: row.returnCode, orderCode: ownOrders.find(order => order.id === row.orderId)!.code, dateVN: row.returnedAt.toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }), totalRefundDue: row.totalRefundDue, refundedAmount: row.refundedAmount })));
    sheet('So_quy', vouchers.map(row => ({ code: row.code, sourceCode: row.sourceCode, account: row.account.code, sourceType: row.sourceType, direction: row.direction, amount: row.amount, dateVN: row.occurredAt.toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }) })));
    sheet('Bien_dong_kho', ownInventory.map(row => ({ sku: row.ingredient.sku, name: row.ingredient.name, type: row.type, quantity: row.quantity, unit: row.ingredient.unit, costAmount: row.costAmount, dateVN: row.createdAt.toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }) })));
    XLSX.writeFile(workbook, path.join(outputDirectory, 'SYN-RPT-dataset.xlsx'));
    fs.writeFileSync(path.join(outputDirectory, 'daily-summary.csv'), '\uFEFF' + XLSX.utils.sheet_to_csv(workbook.Sheets.Tong_hop_ngay));
  }
  if (failures.length) throw new Error(`Report fixture audit failed: ${failures.slice(0, 6).join('; ')}`);
  return { ...result, daily: undefined };
}

if (require.main === module) auditReportSamples(process.argv.find(value => value.startsWith('--output='))?.slice(9))
  .then(result => console.log(JSON.stringify(result))).catch(error => { console.error(JSON.stringify({ failed: true, message: error.constructor === Error ? error.message : 'Report audit failed.' })); process.exitCode = 1; }).finally(() => prisma.$disconnect());
