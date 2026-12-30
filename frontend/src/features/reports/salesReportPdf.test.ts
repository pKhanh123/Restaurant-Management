import { describe, expect, it, vi } from 'vitest';
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
import { createSalesReportPdfHtml } from './salesReportPdf';

describe('sales report PDF definitions', () => {
  it('keeps invoice value, returns and net value separate and describes estimated contribution', () => {
    const html = createSalesReportPdfHtml({ date: '2026-10-03', totalOrders: 1, completedOrders: 1, cancelledOrders: 0,
      totalRevenue: 500000, salesReturnValue: 100000, netRevenue: 400000, averageOrderValue: 500000, averagePrepTimeSec: 60, topSellers: [],
      profitSummary: { totalRevenue: 500000, totalCogs: 80000, grossProfit: 320000, grossMargin: 80 } });
    expect(html).toContain('Trả hàng trong ngày'); expect(html).toContain('100.000'); expect(html).toContain('400.000');
    expect(html).toContain('320.000'); expect(html).toContain('không phải lợi nhuận kế toán');
    expect(html).toContain('Tiền hoàn ghi nhận riêng theo ngày chi tiền');
  });
});
