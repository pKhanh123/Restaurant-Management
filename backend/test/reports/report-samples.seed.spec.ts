import { beforeEach, describe, expect, it } from 'vitest';
import { prismaTest as db, truncateAllTables } from '../helpers/database';
import { seedReportSamples } from '../../src/scripts/seed-report-samples';
import { reportSamplePlan } from '../../src/scripts/report-sample-plan';
import { ReportsService } from '../../src/modules/reports/reports.service';
import { EndOfDayReportService } from '../../src/modules/reports/end-of-day/end-of-day.service';
import { parseEndOfDayQuery } from '../../src/modules/reports/end-of-day/end-of-day.schemas';

describe('historical report fixtures through business services', () => {
  beforeEach(truncateAllTables);
  it('keeps linked money/stock/times coherent, preserves old rows, reconciles reports and replays without writes', async () => {
    const owner = await db.user.create({ data: { username: 'report-owner', name: 'Owner', role: 'ADMIN', passwordHash: 'untouched-fixture' } });
    const old = await db.order.create({ data: { code: 'KEEP-OLD', totalAmount: 100, vatAmount: 8, finalAmount: 108 } });
    const options = { days: 3, endDate: '2026-10-03', seed: 20261230 };
    const result = await seedReportSamples(options);
    expect(result.replay).toBe(false);
    expect(await db.user.findUnique({ where: { id: owner.id } })).toEqual(owner);
    expect(await db.order.findUnique({ where: { id: old.id } })).toEqual(old);
    const orders = await db.order.findMany({ where: { code: { startsWith: 'SYN-RPT-' } }, include: { paymentTransactions: true } });
    expect(orders.length).toBe(reportSamplePlan(options).flatMap(day => day.orders).length);
    for (const order of orders) {
      expect(order.createdAt.getTime()).toBeLessThanOrEqual((order.paidAt ?? order.cancelledAt)!.getTime());
      if (order.paidAt) expect(order.paymentTransactions[0].confirmedAt).toEqual(order.paidAt);
      if (order.preparingAt && order.readyAt) expect(order.preparingAt.getTime()).toBeLessThan(order.readyAt.getTime());
    }
    for (const ingredient of await db.ingredient.findMany({ where: { sku: { startsWith: 'SYN-RPT-' } } })) {
      const stock = await db.inventoryTransaction.aggregate({ where: { ingredientId: ingredient.id }, _sum: { quantity: true } });
      expect(ingredient.currentStock).toBeCloseTo(stock._sum.quantity ?? 0, 6);
    }
    for (const day of reportSamplePlan(options)) {
      const daily = (await ReportsService.getDailyReport(day.date)).report;
      const summary = (await new EndOfDayReportService().get(parseEndOfDayQuery({ date: day.date, concern: 'SUMMARY' }))).summary as any;
      expect(daily.netRevenue).toBe(summary.sales.netInvoiceValue);
      expect(daily.profitSummary.grossProfit).toBe(summary.estimatedContributionAfterWaste);
    }
    const shifts = await db.cashDrawerShift.findMany();
    expect(shifts).toHaveLength(3); expect(shifts.every(row => row.status === 'CLOSED' && row.varianceAtClose === 0n)).toBe(true);
    const auditCount = await db.auditLog.count(), vouchers = await db.cashVoucher.findMany();
    expect((await seedReportSamples(options)).replay).toBe(true);
    expect(await db.auditLog.count()).toBe(auditCount); expect(await db.cashVoucher.findMany()).toEqual(vouchers);
    await expect(seedReportSamples({ ...options, seed: 42 })).rejects.toThrow('another configuration');
  }, 120_000);
});
