import { beforeEach, describe, expect, it } from 'vitest';
import { prismaTest as db, truncateAllTables } from '../helpers/database';
import { EndOfDayReportService } from '../../src/modules/reports/end-of-day/end-of-day.service';
import { parseEndOfDayQuery } from '../../src/modules/reports/end-of-day/end-of-day.schemas';
import { ReportsService } from '../../src/modules/reports/reports.service';
import { seedOperationalSamples } from '../../src/scripts/seed-operational-samples';

describe('cashflow across repeated historical date queries', () => {
  beforeEach(truncateAllTables);
  it('keeps manual payments, voucher reconciliation and detail totals when switching dates and returning', async () => {
    const actor = await db.user.create({ data: { username: 'multi-day-report', name: 'Fixture', passwordHash: 'fixture', role: 'ADMIN' } });
    // Populate every integrated money family so the planner cannot prune empty source branches.
    await seedOperationalSamples(2);
    const account = await db.financialAccount.findUniqueOrThrow({ where: { code: 'CASH' } });
    const category = await db.cashFlowCategory.findUniqueOrThrow({ where: { code: 'CUSTOMER_PAYMENT' } });
    // A realistic history changes the optimizer plan; the tiny/empty-source fixture does not reproduce it.
    const unrelated = await db.order.create({ data: { code: 'UNRELATED-HISTORY', totalAmount: 1000, vatAmount: 0, finalAmount: 1000 } });
    await db.orderPaymentTransaction.createMany({ data: Array.from({ length: 1000 }, () => ({ orderId: unrelated.id, status: 'SUCCESS' as const, paymentMethod: 'CASH' as const, amount: 1, confirmedAt: new Date('2026-11-01T12:00:00+07:00') })) });
    const unrelatedPayments = await db.orderPaymentTransaction.findMany({ where: { orderId: unrelated.id } });
    await db.cashVoucher.createMany({ data: unrelatedPayments.map(row => ({ code: `UNRELATED-${row.id}`, sourceType: 'ORDER_PAYMENT' as const,
      sourceTransactionId: row.id, sourceKey: `ORDER_PAYMENT:${row.id}`, direction: 'RECEIPT' as const, amount: 1,
      accountId: account.id, categoryId: category.id, createdByUserId: actor.id, occurredAt: row.confirmedAt!, paymentMethod: 'CASH' as const })) });
    for (const [index, date] of ['2026-10-01', '2026-10-16'].entries()) {
      const occurredAt = new Date(`${date}T12:00:00+07:00`), amount = (index + 1) * 100;
      const order = await db.order.create({ data: { code: `SYN-RPT-MULTI-${index}`, paymentStatus: 'PAID', paymentMethod: 'CASH', paidAt: occurredAt,
        totalAmount: amount, vatAmount: 0, finalAmount: amount } });
      const payment = await db.orderPaymentTransaction.create({ data: { orderId: order.id, status: 'SUCCESS', paymentMethod: 'CASH', amount, confirmedAt: occurredAt, confirmedByUserId: actor.id } });
      await db.cashVoucher.createMany({ data: ([
        { code: `SYN-RPT-RECEIPT-${index}`, sourceType: 'ORDER_PAYMENT', sourceTransactionId: payment.id, sourceKey: `ORDER_PAYMENT:${payment.id}`, direction: 'RECEIPT', amount },
        { code: `SYN-RPT-MANUAL-${index}`, sourceType: 'MANUAL', sourceKey: `MANUAL:${actor.id}:multi-${index}`, direction: 'PAYMENT', amount: amount / 10 }
      ] as const).map(row => ({ ...row, accountId: account.id, categoryId: category.id, createdByUserId: actor.id, occurredAt, paymentMethod: 'CASH' as const, note: 'SYN-RPT historical fixture' })) });
    }
    const service = new EndOfDayReportService();
    for (const [date, amount] of [['2026-10-01', 100], ['2026-10-16', 200], ['2026-10-01', 100]] as const) {
      await ReportsService.getDailyReport(date);
      await service.get(parseEndOfDayQuery({ date, concern: 'SUMMARY' }));
      const report = await service.get(parseEndOfDayQuery({ date, concern: 'CASHFLOW', search: 'SYN-RPT' }));
      expect(report.summary).toMatchObject({ totalReceipts: amount, totalPayments: amount / 10, unreconciledCount: 0 });
      expect(report.rows).toHaveLength(2);
      expect(report.rows.every(row => 'cashVoucherId' in row && row.cashVoucherId !== null)).toBe(true);
    }
  });
});
