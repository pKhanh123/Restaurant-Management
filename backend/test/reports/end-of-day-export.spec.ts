import { afterAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { EndOfDayReportResponse } from '../../src/modules/reports/end-of-day/end-of-day.types';
import { EndOfDayReportService } from '../../src/modules/reports/end-of-day/end-of-day.service';
import { parseEndOfDayQuery } from '../../src/modules/reports/end-of-day/end-of-day.schemas';
import { prismaTest } from '../helpers/database';

afterAll(async () => prismaTest.$disconnect());

export const snapshot: EndOfDayReportResponse = {
  metadata: { date: '2026-08-15', from: '2026-08-14T17:00:00.000Z', to: '2026-08-15T17:00:00.000Z',
    timezone: 'Asia/Ho_Chi_Minh', asOf: '2026-08-15T10:00:00.000Z', generatedAt: '2026-08-15T10:00:01.000Z',
    concern: 'SUMMARY', view: 'HORIZONTAL', operatingScope: { code: 'MAIN', name: 'Nhà hàng chính', locked: true } },
  hasData: true, summary: { netInvoiceValue: 880, cashflow: { byAccount: [{ label: 'Cash', value: 1, totalReceipts: 0, totalPayments: 120, netCashFlow: -120, eventCount: 1 }] }, invariantCounters: { unreconciledCount: 1 } },
  rows: [{ domain: 'SALES', recordKind: 'INVOICE', occurredAt: '2026-08-15T09:01:00.000Z', sourceKey: 'SALES:INVOICE:1', detail: {
    recordType: 'INVOICE', documentCode: '=HYPERLINK("evil")', amount: 1000, legacyPaymentMethodFallback: true } },
    { domain: 'CASHFLOW', recordKind: 'ORDER_PAYMENT', occurredAt: '2026-08-15T09:00:00.000Z', sourceKey: 'CASHFLOW:2', detail: {
      sourceType: 'ORDER_PAYMENT', documentCode: 'PAY-1', amount: -120, accountName: 'Cash' } }],
  pagination: { page: 1, pageSize: 2, totalRows: 2, totalPages: 1 }, filterOptions: {}
};

describe('end-of-day workbook', () => {
  it('rejects text exceeding Excel cell capacity with actionable 413 instead of an internal write error', async () => {
    const module = await import('../../src/modules/reports/end-of-day/end-of-day.export');
    expect(() => module.serializeEndOfDayWorkbook({ ...snapshot, metadata: { ...snapshot.metadata, concern: 'CANCELLED_ITEMS' }, rows: [{ reason: 'x'.repeat(32768) }] }))
      .toThrow(expect.objectContaining({ statusCode: 413, code: 'REPORT_EXPORT_TOO_LARGE' }));
  });
  it('matches real unpaginated service rows and aggregates for a filtered MySQL fixture', async () => {
    const codes = ['TASK9-MATCH-1', 'TASK9-MATCH-2', 'TASK9-EXCLUDED'];
    try {
      for (const [index, code] of codes.entries()) await prismaTest.order.create({ data: {
        code, status: 'COMPLETED', orderType: 'TAKE_AWAY', completedAt: new Date('2031-08-15T05:00:00Z'), paidAt: new Date('2031-08-15T05:00:00Z'), paymentStatus: 'PAID',
        createdAt: new Date('2030-01-01T00:00:00Z'), vatAmount: 0, totalAmount: (index + 1) * 100, finalAmount: (index + 1) * 100
      } });
      const query = parseEndOfDayQuery({ date: '2031-08-15', search: 'TASK9-MATCH', page: 2, pageSize: 1 });
      const result = await new EndOfDayReportService(prismaTest).get(query, { mode: 'EXPORT', maxRows: 50000 });
      expect(result.rows).toHaveLength(2);
      expect(result.summary).toMatchObject({ netInvoiceValue: 300 });
      const module = await import('../../src/modules/reports/end-of-day/end-of-day.export').catch(() => null);
      expect(module).not.toBeNull();
      const book = XLSX.read(module!.serializeEndOfDayWorkbook({ ...result, filters: query }), { type: 'buffer' });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets.Data);
      expect(rows).toHaveLength(result.rows.length);
      expect(rows.reduce((total, row) => total + Number(row['Giá trị ký dấu (VND)']), 0)).toBe(300);
      expect(XLSX.utils.sheet_to_json(book.Sheets.Summary)).toContainEqual(expect.objectContaining({ key: 'netInvoiceValue', 'Chỉ tiêu': 'Giá trị hóa đơn thuần (VND)', value: 300 }));
    } finally { await prismaTest.order.deleteMany({ where: { code: { in: codes } } }); }
  });
  it('serializes every normalized detail and summary with metadata, filters and quality flags', async () => {
    // Dynamic import lets RED assert the missing serializer rather than a collection error.
    const module = await import('../../src/modules/reports/end-of-day/end-of-day.export').catch(() => null);
    expect(module, 'workbook serializer must exist').not.toBeNull();
    const buffer = module!.serializeEndOfDayWorkbook({ ...snapshot, filters: { fromTime: '08:00', page: 9, pageSize: 2 } });
    const book = XLSX.read(buffer, { type: 'buffer' });
    expect(book.SheetNames).toEqual(['Data', 'Summary', 'Metadata', 'Breakdowns', 'Bán hàng', 'Thu chi', 'Hàng hóa', 'Hủy món', 'Hướng dẫn']);
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets.Data);
    expect(rows.map(row => row['Nhóm'])).toEqual(['Bán hàng', 'Thu chi']);
    expect(rows[0]).not.toHaveProperty('detail');
    expect(XLSX.utils.sheet_to_json(book.Sheets['Bán hàng'])).toMatchObject([{ 'Giá trị ký dấu (VND)': 1000, 'Phương thức lịch sử': true }]);
    expect(XLSX.utils.sheet_to_json(book.Sheets['Thu chi'])).toMatchObject([{ 'Tiền thực thu (+) / chi (-) (VND)': -120, 'Tài khoản': 'Cash' }]);
    expect(book.Sheets['Bán hàng'].C2).toMatchObject({ t: 's', v: '=HYPERLINK("evil")' });
    expect(book.Sheets['Bán hàng'].C2.f).toBeUndefined();
    expect(XLSX.utils.sheet_to_json(book.Sheets.Breakdowns)).toMatchObject([
      { 'Mã nhóm chỉ tiêu': 'cashflow.byAccount', 'Nhãn nhóm chỉ tiêu': 'Thu chi / Theo tài khoản', 'Nhóm chi tiết': 'Cash', 'Mã nhóm chi tiết': 1, 'Thu chi thuần (VND)': -120, 'Số sự kiện': 1 }
    ]);
    const summary = XLSX.utils.sheet_to_json(book.Sheets.Summary);
    expect(summary).toContainEqual(expect.objectContaining({ key: 'netInvoiceValue', value: 880 }));
    expect(summary).toContainEqual(expect.objectContaining({ key: 'invariantCounters.unreconciledCount', value: 1 }));
    const metadata = XLSX.utils.sheet_to_json(book.Sheets.Metadata);
    for (const key of ['from', 'to', 'timezone', 'asOf', 'generatedAt']) {
      expect(metadata).toContainEqual({ key, value: snapshot.metadata[key as keyof typeof snapshot.metadata] });
    }
    expect(metadata).toContainEqual({ key: 'filters.fromTime', value: '08:00' });
    expect(metadata).not.toContainEqual(expect.objectContaining({ key: 'filters.page' }));
    expect(metadata).toContainEqual({ key: 'operatingScope.name', value: 'Nhà hàng chính' });
  });
  it.each([
    ['SALES', 'Loại hóa đơn'], ['CASHFLOW', 'Nguồn thu chi'], ['GOODS', 'Món phục vụ / biến động kho'], ['CANCELLED_ITEMS', 'Loại hủy']
  ] as const)('keeps stable columns in an empty %s workbook', async (concern, firstColumn) => {
    const { serializeEndOfDayWorkbook } = await import('../../src/modules/reports/end-of-day/end-of-day.export');
    const book = XLSX.read(serializeEndOfDayWorkbook({ ...snapshot, metadata: { ...snapshot.metadata, concern },
      hasData: false, rows: [], summary: {}, pagination: { page: 1, pageSize: 1, totalRows: 0, totalPages: 0 } }), { type: 'buffer' });
    expect(book.Sheets.Data.A1.v).toBe(firstColumn);
    expect(XLSX.utils.sheet_to_json(book.Sheets.Data)).toEqual([]);
    expect(XLSX.utils.sheet_to_json(book.Sheets.Metadata)).toContainEqual({ key: 'hasData', value: false });
  });

  it('keeps served subtotal, inventory value and quantity as separate numeric cells', async () => {
    const { serializeEndOfDayWorkbook } = await import('../../src/modules/reports/end-of-day/end-of-day.export');
    const book = XLSX.read(serializeEndOfDayWorkbook({ ...snapshot, metadata: { ...snapshot.metadata, concern: 'GOODS' },
      rows: [
        { recordType: 'SALE_ITEM', documentCode: 'TEST-DISH', unit: 'portion', quantity: 2, amount: 42000 },
        { recordType: 'INVENTORY_EVENT', inventoryType: 'AUTO_DEDUCT', unit: 'kg', quantity: -0.25, amount: -3200, signedCostAmount: -3200 }
      ] }), { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets.Data, { defval: null });
    expect(rows).toMatchObject([
      { 'Đơn vị': 'portion', 'Số lượng ký dấu': 2, 'Thành tiền món phục vụ (VND)': 42000, 'Biến động giá vốn ký dấu (VND)': '' },
      { 'Đơn vị': 'kg', 'Số lượng ký dấu': -0.25, 'Thành tiền món phục vụ (VND)': '', 'Biến động giá vốn ký dấu (VND)': -3200 }
    ]);
  });

  it('rejects oversized snapshots and configured memory limits instead of truncating', async () => {
    const module = await import('../../src/modules/reports/end-of-day/end-of-day.export').catch(() => null);
    expect(module).not.toBeNull();
    expect(() => module!.serializeEndOfDayWorkbook({ ...snapshot, pagination: { ...snapshot.pagination, totalRows: 50001 } }))
      .toThrow(expect.objectContaining({ statusCode: 413, code: 'REPORT_EXPORT_TOO_LARGE', details: { estimatedRows: 50001, maxRows: 50000 } }));
    expect(() => module!.serializeEndOfDayWorkbook(snapshot, { maxBytes: 64 })).toThrow(expect.objectContaining({ statusCode: 413 }));
  });
});
