import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prismaTest as db, truncateAllTables } from '../helpers/database';
import { seedOperationalSamples } from '../../src/scripts/seed-operational-samples';

describe('append-only synthetic operational samples', () => {
  beforeEach(truncateAllTables);
  afterAll(() => db.$disconnect());
  it('creates linked documents through services, preserves old rows and is a no-op on replay', async () => {
    const administrator = await db.user.create({ data: { username: 'sample-owner', name: 'Existing owner', role: 'ADMIN', passwordHash: 'unchanged-fixture-hash' } });
    const existing = await db.customer.create({ data: { code: 'KEEP-CUSTOMER', name: 'Preserved sample' } });
    const first = await seedOperationalSamples(2);
    expect(first.replay).toBe(false);
    expect(first.samples).toMatchObject({ customers: 2, menuItems: 2, ingredients: 2, suppliers: 2, deliveryPartners: 2,
      tables: 2, vouchers: 2, reservations: 2, orders: 4, receipts: 2, purchaseReturns: 2, checks: 2, wastes: 2,
      returns: 2, employees: 2, schedules: 2, attendance: 2, payrollLines: 2, commissionRules: 2, drawerShifts: 2 });
    expect(first.samples.commissionEntries).toBeGreaterThanOrEqual(2);
    expect(first.samples.cashVouchers).toBeGreaterThanOrEqual(2);
    expect(await db.customer.findUnique({ where: { id: existing.id } })).toEqual(existing);
    expect(await db.user.findUnique({ where: { id: administrator.id } })).toEqual(administrator);
    const ordersBefore = await db.order.findMany({ orderBy: { id: 'asc' } });
    const vouchersBefore = await db.cashVoucher.findMany({ orderBy: { id: 'asc' } });
    const stockBefore = await db.ingredient.findMany({ orderBy: { id: 'asc' } });
    const auditBefore = await db.auditLog.count();
    const second = await seedOperationalSamples(2);
    expect(second.replay).toBe(true); expect(second.samples).toEqual(first.samples);
    expect(await db.order.findMany({ orderBy: { id: 'asc' } })).toEqual(ordersBefore);
    expect(await db.cashVoucher.findMany({ orderBy: { id: 'asc' } })).toEqual(vouchersBefore);
    expect(await db.ingredient.findMany({ orderBy: { id: 'asc' } })).toEqual(stockBefore);
    expect(await db.auditLog.count()).toBe(auditBefore);
    const lockedAccounts = await db.user.findMany({ where: { username: { startsWith: 'syn_ops_' } } });
    expect(lockedAccounts.every(user => user.lockedAt !== null && user.role !== 'ADMIN')).toBe(true);
    for (const ingredient of stockBefore) {
      const sum = await db.inventoryTransaction.aggregate({ where: { ingredientId: ingredient.id }, _sum: { quantity: true } });
      expect(ingredient.currentStock).toBeCloseTo(sum._sum.quantity ?? 0, 6);
    }
    const expanded = await seedOperationalSamples(3);
    expect(expanded.samples).toMatchObject({ customers: 3, employees: 3, payrollLines: 3, orders: 6, returns: 3, drawerShifts: 3 });
    expect(await db.employeePayrollBatch.count({ where: { code: { startsWith: 'SYN-OPS' } } })).toBe(2);
  });
});
