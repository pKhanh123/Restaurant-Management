import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import path from 'path';
import { resolveTestDatabaseTarget } from '../../scripts/test-database-guard';

// Load .env tu thu muc goc monorepo (WebAppQuanLyNhaHang/.env)
// process.cwd() trong test = backend/ nen can di len 1 cap
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') }); // fallback

const testTarget = resolveTestDatabaseTarget(process.env);

// Kiem tra an toan tuyet doi de khong bao gio xoa nham Development DB trong test
export function validateTestEnvironment() {
  resolveTestDatabaseTarget(process.env);
}

export const prismaTest = new PrismaClient({
  datasources: {
    db: {
      url: testTarget.url
    }
  }
});

export async function seededUserIds() {
  const users = await prismaTest.user.findMany({
    where: { username: { in: ['admin', 'cashier', 'kitchen'] } },
    select: { username: true, id: true }
  });
  const ids = new Map(users.map(({ username, id }) => [username, id]));
  const admin = ids.get('admin');
  const cashier = ids.get('cashier');
  const kitchen = ids.get('kitchen');
  if (admin === undefined || cashier === undefined || kitchen === undefined) {
    throw new Error('Seeded test users are missing');
  }
  return { admin, cashier, kitchen };
}

export async function truncateAllTables() {
  validateTestEnvironment();
  // FOREIGN_KEY_CHECKS is per MySQL session. DELETE in a transaction pins every
  // statement to one connection; TRUNCATE would implicitly commit the transaction.
  await prismaTest.$transaction(async (tx) => {
    const rows = await tx.$queryRawUnsafe<Array<Record<string, string>>>('SHOW TABLES');
    const tables = rows.flatMap((row) => Object.values(row));
    await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
    try {
      for (const table of tables) {
        if (['_prisma_migrations', 'branch'].includes(table.toLowerCase())) continue;
        await tx.$executeRawUnsafe(`DELETE FROM \`${table.replaceAll('`', '``')}\``);
      }
      if (tables.some(table => table.toLowerCase() === 'branch')) {
        await tx.branch.deleteMany({ where: { code: { not: 'MAIN' } } });
      }
    } finally {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    }
  }, { timeout: 120_000 });
  // The Cashbook foundation migration seeds these defaults. Recreate them after
  // cleanup so legacy transaction tests exercise the post-migration baseline.
  const baselineAt = new Date();
  await prismaTest.financialAccount.upsert({
    where: { code: 'CASH' },
    create: { code: 'CASH', name: 'Tiền mặt', type: 'CASH', openingAt: baselineAt, isDefault: true },
    update: { name: 'Tiền mặt', type: 'CASH', openingBalance: 0, openingAt: baselineAt, isDefault: true, isActive: true }
  });
  await prismaTest.cashbookSetting.upsert({
    where: { id: 1 },
    create: { id: 1, activatedAt: null },
    update: { activatedAt: null, activatedByUserId: null }
  });
  const systemCategories = [
    ['CUSTOMER_PAYMENT', 'Khách thanh toán', 'RECEIPT', false],
    ['SUPPLIER_REFUND', 'Nhà cung cấp hoàn tiền', 'RECEIPT', false],
    ['OTHER_INCOME', 'Thu khác', 'RECEIPT', true],
    ['SUPPLIER_PAYMENT', 'Trả nhà cung cấp', 'PAYMENT', false],
    ['CUSTOMER_REFUND', 'Hoàn tiền khách', 'PAYMENT', false],
    ['OPERATING_EXPENSE', 'Chi phí vận hành', 'PAYMENT', true],
    ['OTHER_EXPENSE', 'Chi khác', 'PAYMENT', true],
    ['REVERSAL_RECEIPT', 'Đảo phiếu chi', 'RECEIPT', false],
    ['REVERSAL_PAYMENT', 'Đảo phiếu thu', 'PAYMENT', false],
    ['PAYROLL_PAYMENT', 'Chi trả lương', 'PAYMENT', false]
  ] as const;
  await prismaTest.cashFlowCategory.createMany({
    data: systemCategories.map(([code, name, direction, affectsBusinessResultDefault]) => ({
      code, name, direction, affectsBusinessResultDefault, isSystem: true, isActive: true, updatedAt: baselineAt
    }))
  });
}

export async function seedEmployeeSettingsBaselines(branchId: number, createdByUserId?: number) {
  const effectiveFrom = new Date('1970-01-01T00:00:00.000Z');
  await prismaTest.branchPayrollPolicyVersion.create({
    data: { branchId, effectiveFrom, revision: 1, createdByUserId }
  });
  await prismaTest.branchWorkweekPolicyVersion.create({
    data: { branchId, effectiveFrom, revision: 1, createdByUserId }
  });
}
