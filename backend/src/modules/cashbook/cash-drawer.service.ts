import { visibleCashVouchers } from './cashbook-visibility';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';
import { AuditService } from '../audit/audit.service';
import { normalizeCashbookPersistenceError } from './cashbook-posting.service';

const people = { openedBy: { select: { id: true, name: true } }, closedBy: { select: { id: true, name: true } } } as const;
const committed = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted };
const snapshot = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };
type Shift = Prisma.CashDrawerShiftGetPayload<{ include: typeof people }>;
type Tx = Prisma.TransactionClient;
interface Actor { id: number; name: string; role: string }
interface Page { page: number; pageSize: number }
interface CashTotals { receipts: bigint; payments: bigint }
const zero = () => ({ receipts: 0n, payments: 0n });

function safeVnd(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw ApiError.conflict('Số tiền vượt giới hạn hiển thị chính xác.');
  return result;
}

async function cashTotals(tx: Tx, ids: number[]): Promise<Map<number, CashTotals>> {
  if (!ids.length) return new Map();
  // An original voucher continues to count on its own shift after cancellation.
  // Its reversal is a separate cash movement on the shift where it actually happened.
  const rows = await tx.$queryRaw<Array<{ drawerShiftId: number; direction: 'PAYMENT' | 'RECEIPT'; amountVnd: string }>>`
    SELECT drawerShiftId, direction, CAST(SUM(amount) AS CHAR) AS amountVnd
    FROM CashVoucher WHERE drawerShiftId IN (${Prisma.join(ids)})
    GROUP BY drawerShiftId, direction`;
  const sums = new Map<number, CashTotals>();
  for (const row of rows) {
    const value = sums.get(row.drawerShiftId) ?? zero();
    const col = row.direction === 'RECEIPT' ? 'receipts' : 'payments';
    value[col] = BigInt(row.amountVnd);
    sums.set(row.drawerShiftId, value);
  }
  return sums;
}

function dto(shift: Shift, live?: CashTotals) {
  const { id, accountId, status, openedAt, openedBy, closedAt, closedBy, varianceReason } = shift;
  const closed = status === 'CLOSED';
  if (closed && [shift.countedCash, shift.closingReceipts, shift.closingPayments, shift.expectedAtClose, shift.varianceAtClose].some(v => v == null)) {
    throw ApiError.conflict('Phiên đã chốt nhưng thiếu số liệu chốt; cần đối chiếu hồ sơ gốc.');
  }
  const receipts = closed ? shift.closingReceipts! : live?.receipts ?? 0n;
  const payments = closed ? shift.closingPayments! : live?.payments ?? 0n;
  return { id, accountId, status, openedAt, openedBy, closedAt, closedBy, openingFloat: safeVnd(shift.openingFloat),
    cashReceipts: safeVnd(receipts), cashPayments: safeVnd(payments),
    expectedCash: safeVnd(closed ? shift.expectedAtClose! : shift.openingFloat + receipts - payments),
    countedCash: closed ? safeVnd(shift.countedCash!) : null, variance: closed ? safeVnd(shift.varianceAtClose!) : null,
    varianceReason };
}

async function lockAccount(tx: Tx, id: number) {
  const [account] = await tx.$queryRaw<Array<{ id: number; type: string; isActive: boolean }>>`
    SELECT id, type, isActive FROM FinancialAccount WHERE id = ${id} FOR UPDATE`;
  if (!account) throw ApiError.notFound('Không tìm thấy tài khoản quỹ.');
  return account;
}

async function serializeShift(tx: Tx, shift: Shift) {
  if (shift.status === 'CLOSED') return dto(shift);
  return dto(shift, (await cashTotals(tx, [shift.id])).get(shift.id));
}

export class CashDrawerService {
  static async open(actor: Actor, input: { accountId: number; openingFloat: number; requestId: string }) {
    return prisma.$transaction(async tx => {
      const [setting] = await tx.$queryRaw<Array<{ activatedAt: Date | null }>>`SELECT activatedAt FROM CashbookSetting WHERE id = 1 FOR SHARE`;
      const account = await lockAccount(tx, input.accountId);
      const replay = await tx.cashDrawerShift.findUnique({ where: { accountId_openedById_openRequestId: {
        accountId: account.id, openedById: actor.id, openRequestId: input.requestId } }, include: people });
      if (replay) {
        if (replay.openingFloat !== BigInt(input.openingFloat)) throw ApiError.conflict('Mã yêu cầu mở ca đã dùng với số tiền khác.', 'IDEMPOTENCY_KEY_REUSED');
        return serializeShift(tx, replay);
      }
      if (!setting?.activatedAt) throw ApiError.conflict('Cần kích hoạt Sổ quỹ trước khi mở phiên két.');
      if (account.type !== 'CASH' || !account.isActive) throw ApiError.conflict('Chỉ mở phiên cho quỹ tiền mặt đang hoạt động.');
      if (await tx.cashDrawerShift.findUnique({ where: { openAccountId: account.id }, select: { id: true } })) {
        throw ApiError.conflict('Quỹ tiền mặt đang có phiên mở. Hãy chốt phiên trước.');
      }
      const shift = await tx.cashDrawerShift.create({ data: { accountId: account.id, openAccountId: account.id,
        openedById: actor.id, openedAt: new Date(), openRequestId: input.requestId, openingFloat: BigInt(input.openingFloat) }, include: people });
      await AuditService.logInTransaction(tx, { action: 'CASHBOOK_DRAWER_OPENED', targetType: 'CashDrawerShift', targetId: shift.id,
        actorId: actor.id, actorName: actor.name, metadata: { accountId: account.id, openingFloat: input.openingFloat } });
      return dto(shift);
    }, committed).catch(normalizeCashbookPersistenceError);
  }

  static async close(actor: Actor, id: number, input: { countedCash: number; expectedCash?: number; varianceReason?: string; requestId: string }) {
    const reason = input.varianceReason?.trim() || null;
    return prisma.$transaction(async tx => {
      const lookup = await tx.cashDrawerShift.findUnique({ where: { id }, select: { accountId: true } });
      if (!lookup) throw ApiError.notFound('Không tìm thấy phiên két.');
      await lockAccount(tx, lookup.accountId);
      // The row is re-read after waiting for the same account lock used by every cash posting.
      const shift = await tx.cashDrawerShift.findUniqueOrThrow({ where: { id }, include: people });
      if (actor.role !== 'ADMIN' && actor.id !== shift.openedById) throw ApiError.forbidden('Chỉ người mở phiên hoặc quản trị viên được chốt két.');
      if (shift.status === 'CLOSED') {
        if (shift.closedById === actor.id && shift.closeRequestId === input.requestId
          && shift.countedCash === BigInt(input.countedCash) && shift.varianceReason === reason) return dto(shift);
        throw ApiError.conflict('Phiên két đã chốt. Không thể sửa số thực đếm.');
      }
      const totals = (await cashTotals(tx, [id])).get(id) ?? zero();
      const expected = shift.openingFloat + totals.receipts - totals.payments;
      if (input.expectedCash !== undefined && BigInt(input.expectedCash) !== expected) {
        throw ApiError.conflict('Số tiền dự kiến trong két đã đổi. Tải lại phiên và kiểm tra số đếm trước khi chốt.');
      }
      const variance = BigInt(input.countedCash) - expected;
      if (variance !== 0n && !reason) throw ApiError.badRequest('Cần ghi lý do khi tiền thực đếm lệch số dự kiến.');
      const closed = await tx.cashDrawerShift.update({ where: { id }, data: { status: 'CLOSED', openAccountId: null, closedAt: new Date(),
        closedById: actor.id, closeRequestId: input.requestId, countedCash: BigInt(input.countedCash), closingReceipts: totals.receipts,
        closingPayments: totals.payments, expectedAtClose: expected, varianceAtClose: variance, varianceReason: reason }, include: people });
      const display = dto(closed);
      await AuditService.logInTransaction(tx, { action: 'CASHBOOK_DRAWER_CLOSED', targetType: 'CashDrawerShift', targetId: id,
        actorId: actor.id, actorName: actor.name, metadata: { accountId: shift.accountId, cashReceipts: display.cashReceipts,
          cashPayments: display.cashPayments, expectedCash: display.expectedCash, countedCash: input.countedCash, variance: display.variance, reason } });
      return display;
    }, committed).catch(normalizeCashbookPersistenceError);
  }

  static list({ accountId, page, pageSize }: Page & { accountId?: number }) {
    return prisma.$transaction(async tx => {
      const where = accountId ? { accountId } : {};
      const shifts = await tx.cashDrawerShift.findMany({ where, include: people, orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
        skip: (page-1)*pageSize, take: pageSize });
      const totals = await cashTotals(tx, shifts.filter(s => s.status === 'OPEN').map(s => s.id));
      return { items: shifts.map(s => dto(s, totals.get(s.id))), total: await tx.cashDrawerShift.count({ where }), page, pageSize };
    }, snapshot);
  }

  static detail(id: number, { page, pageSize }: Page, role='ADMIN') {
    return prisma.$transaction(async tx => {
      const shift = await tx.cashDrawerShift.findUnique({ where: { id }, include: people });
      if (!shift) throw ApiError.notFound('Không tìm thấy phiên két.');
      const where = { drawerShiftId: id,...visibleCashVouchers(role) };
      const items = await tx.cashVoucher.findMany({ where, select: {
        id: true, code: true, direction: true, amount: true, occurredAt: true, sourceType: true },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], skip: (page-1)*pageSize, take: pageSize });
      return { shift: await serializeShift(tx, shift), vouchers: { items, total: await tx.cashVoucher.count({ where }), page, pageSize } };
    }, snapshot);
  }
}
