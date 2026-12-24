import type { Prisma } from '@prisma/client';
// Balance calculations stay global; only visible document rows and their filtered subtotal are scoped.
export function visibleCashVouchers(role: string): Prisma.CashVoucherWhereInput {
  if (role === 'ADMIN') return {};
  return { NOT: { OR: [{sourceType:'PAYROLL_PAYMENT'}, { reversalOf:{is:{sourceType:'PAYROLL_PAYMENT'}} }] } };
}
