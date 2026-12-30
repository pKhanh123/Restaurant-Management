import { beforeEach, describe, expect, it } from 'vitest';
import { prismaTest as db, truncateAllTables } from '../helpers/database';
import { ReportsService } from '../../src/modules/reports/reports.service';
import { EndOfDayReportService } from '../../src/modules/reports/end-of-day/end-of-day.service';
import { parseEndOfDayQuery } from '../../src/modules/reports/end-of-day/end-of-day.schemas';

describe('daily and end-of-day net recognition', () => {
  beforeEach(truncateAllTables);
  it('deducts returns by return day and both inventory reversals, independently of refund cash day', async () => {
    const noon = new Date('2026-10-03T12:00:00+07:00');
    const old = new Date('2026-10-02T12:00:00+07:00');
    const next = new Date('2026-10-04T12:00:00+07:00');
    await db.order.create({ data: { code: 'PAID-TODAY', totalAmount: 1_000_000, vatAmount: 0, finalAmount: 1_000_000,
      paymentStatus: 'PAID', status: 'COMPLETED', paidAt: noon, createdAt: old, completedAt: noon } });
    const returned = await db.order.create({ data: { code: 'PAID-EARLIER', totalAmount: 200_000, vatAmount: 0, finalAmount: 200_000,
      paymentStatus: 'PAID', status: 'COMPLETED', paidAt: old, createdAt: old, completedAt: old } });
    await db.orderReturn.create({ data: { orderId: returned.id, returnCode: 'RETURN-TODAY', totalRefundDue: 100_000,
      refundedAmount: 100_000, refundMethod: 'CASH', status: 'COMPLETED', returnedAt: noon, completedAt: next } });
    const ingredient = await db.ingredient.create({ data: { sku: 'NET-TEST', name: 'Test ingredient', unit: 'kg' } });
    await db.inventoryTransaction.createMany({ data: ([
      { type: 'AUTO_DEDUCT', quantity: -10, costAmount: 100_000 },
      { type: 'VOID_RESTORE', quantity: 2, costAmount: 20_000 },
      { type: 'SALES_RETURN', quantity: 3, costAmount: 30_000 },
      { type: 'KITCHEN_WASTE', quantity: -0.5, costAmount: 5_000 }
    ] as const).map(row => ({ ...row, ingredientId: ingredient.id, createdAt: noon })) });
    const { report } = await ReportsService.getDailyReport('2026-10-03');
    expect(report).toMatchObject({ totalRevenue: 1_000_000, salesReturnValue: 100_000, netRevenue: 900_000,
      profitSummary: { salesCogs: 50_000, kitchenWasteCost: 5_000, totalCogs: 55_000, grossProfit: 845_000, grossMargin: 93.9 } });
    const summary = (await new EndOfDayReportService().get(parseEndOfDayQuery({ date: '2026-10-03', concern: 'SUMMARY' }))).summary;
    expect(summary).toMatchObject({ sales: { netInvoiceValue: 900_000 }, goods: { netSalesCogs: 50_000 }, estimatedContributionAfterWaste: 845_000 });
    const tomorrow = (await ReportsService.getDailyReport('2026-10-04')).report;
    expect(tomorrow).toMatchObject({ totalRevenue: 0, salesReturnValue: 0, netRevenue: 0,
      cashDrawer: { totalPayments: 100_000 }, profitSummary: { grossProfit: 0, grossMargin: 0 } });
    // A return-only day is a real negative net value, never clamped to zero.
    await db.order.updateMany({ data: { paidAt: old } });
    const returnOnly = (await ReportsService.getDailyReport('2026-10-03')).report;
    expect(returnOnly).toMatchObject({ totalRevenue: 0, netRevenue: -100_000, profitSummary: { grossProfit: -155_000, grossMargin: 0 } });
  });
});
