import { Prisma, OrderReturnStatus, PaymentStatus, OrderStatus } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { addFinishedStock, finishedUnitsToReturn } from './order-finished-stock';
import { ApiError } from '../../lib/api-error';
import { emitToAll, emitToRoom } from '../../lib/socket';
import { emitInventoryChanged } from '../inventory/inventory.events';
import type { SalesReturnCandidateQuery, SalesReturnCreateInput, SalesReturnQuery } from './sales-return.schemas';
import type { SalesReturnExportRow } from './sales-return.export';
import { manualInventoryReview, planSingleLineInventoryReversal, readInventoryDecision, type InventoryReversalDecision } from './sales-return-inventory';
import { CashbookPostingService, normalizeCashbookPersistenceError, resolveCashbookAccountForPayment } from '../cashbook/cashbook-posting.service';
import { sourceTransactionKey } from '../cashbook/cashbook.domain';
import { voucherSourceId } from '../cashbook/sales-reconciliation.domain';
import { collectInvoiceCredits } from '../cashbook/sales-reconciliation.service';
import { cashbookChangedEvent } from '../cashbook/cashbook.events';
import { EmployeeCommissionRecognitionService } from '../employee-commissions/employee-commission.recognition.service';
import { settleCancellationInventory } from './cancellation-inventory';
import { recordOrderVoidCancellations } from './order-cancellation.service';
import { syncOrderTable } from './order-workflow';
import { AuditService } from '../audit/audit.service';
import { VouchersService } from '../vouchers/vouchers.service';

async function getPrisma(): Promise<PrismaClient> { return (await import('../../config/prisma')).prisma; }
const returnInclude = { lines: { orderBy: { id: 'asc' as const } }, order: { select: { id: true, code: true, table: { select: { tableNumber: true } } } } } satisfies Prisma.OrderReturnInclude;
type ReturnRecord = Prisma.OrderReturnGetPayload<{ include: typeof returnInclude }>;
type Actor = { id: number; name?: string; role: 'ADMIN' | 'CASHIER' };
const txOptions = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30000 };

function dateFilter(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  const result: Prisma.DateTimeFilter = {};
  if (from) result.gte = new Date(`${from}T00:00:00+07:00`);
  if (to) result.lt = new Date(new Date(`${to}T00:00:00+07:00`).getTime() + 86_400_000);
  return result;
}

async function readPersistedInventoryDecision(db: Pick<PrismaClient, 'auditLog'>, returnId: number) {
  const audit = await db.auditLog.findFirst({
    where: { action: 'ORDER_RETURN_COMPLETED', targetType: 'OrderReturn', targetId: returnId },
    orderBy: { id: 'desc' },
    select: { metadata: true }
  });
  const metadata = audit?.metadata;
  return readInventoryDecision(metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? metadata.inventoryReversal
    : undefined);
}

function toDto(row: ReturnRecord, inventoryReversal?: InventoryReversalDecision) {
  return {
    id: row.id, returnCode: row.returnCode, orderId: row.orderId, sourceOrderCode: row.order.code, returnedAt: row.returnedAt,
    tableNumber: row.order.table?.tableNumber ?? null, customerName: null, status: row.status,
    totalRefundDue: row.totalRefundDue, refundedAmount: row.refundedAmount, refundMethod: row.refundMethod, note: row.note,
    createdByUserId: row.createdByUserId, createdByName: row.createdByName, completedAt: row.completedAt,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
    ...(inventoryReversal ? { inventoryReversal } : {}),
    lines: row.lines.map(line => ({ id: line.id, orderItemId: line.orderItemId, menuItemId: line.menuItemId, menuItemSku: line.menuItemSku, menuItemName: line.menuItemName, quantity: line.quantity, unitPrice: line.unitPrice, lineAmount: line.lineAmount, finishedStockRestoredQuantity: line.finishedStockRestoredQuantity }))
  };
}

function baseWhere(query: SalesReturnQuery | SalesReturnCandidateQuery): Prisma.OrderReturnWhereInput {
  const where: Prisma.OrderReturnWhereInput = {};
  if (query.search) where.returnCode = { contains: query.search };
  if (query.tableId) where.order = { tableId: query.tableId };
  const returnedAt = dateFilter(query.from, query.to); if (returnedAt) where.returnedAt = returnedAt;
  return where;
}

function orderWhere(query: SalesReturnCandidateQuery): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = { status: OrderStatus.COMPLETED, paymentStatus: PaymentStatus.PAID };
  if (query.search) where.code = { contains: query.search };
  if (query.tableId) where.tableId = query.tableId;
  const createdAt = dateFilter(query.from, query.to); if (createdAt) where.createdAt = createdAt;
  return where;
}

type RefundInvoice = {
  totalAmount: number; discountAmount: number; vatAmount: number; deliveryFee: number; finalAmount: number;
  items: Array<{ id: number; subtotal: number; quantity: number }>;
};

// Allocate the collected value of merchandise across the immutable invoice lines.
// Cumulative division assigns every last VND once, in stable invoice-line order.
function invoiceRefundAllocation(invoice: RefundInvoice, includeDelivery = false): Map<number, number> | null {
  const { totalAmount, discountAmount, vatAmount, deliveryFee, finalAmount } = invoice;
  const merchandise = totalAmount - discountAmount + vatAmount;
  const refundable = merchandise + (includeDelivery ? deliveryFee : 0);
  const amounts = [totalAmount, discountAmount, vatAmount, deliveryFee, finalAmount];
  if (amounts.some(amount => !Number.isSafeInteger(amount) || amount < 0) ||
      discountAmount > totalAmount || merchandise + deliveryFee !== finalAmount ||
      invoice.items.some(item => !Number.isSafeInteger(item.subtotal) || item.subtotal < 0 || !Number.isSafeInteger(item.quantity) || item.quantity <= 0) ||
      invoice.items.reduce((sum, item) => sum + item.subtotal, 0) !== totalAmount ||
      (totalAmount === 0 && merchandise !== 0)) return null;

  const allocation = new Map<number, number>();
  let previous = 0; let prefix = 0;
  const weight = totalAmount || invoice.items.reduce((sum,item) => sum+item.quantity,0);
  for (const item of [...invoice.items].sort((a, b) => a.id - b.id)) {
    prefix += totalAmount ? item.subtotal : item.quantity;
    const cumulative = weight ? Number(BigInt(refundable) * BigInt(prefix) / BigInt(weight)) : 0;
    allocation.set(item.id, cumulative - previous);
    previous = cumulative;
  }
  return allocation;
}

const cumulativeRefund = (lineTotal: number, quantity: number, sold: number) =>
  Number(BigInt(lineTotal) * BigInt(quantity) / BigInt(sold));

const reconciliationRequired = () => ApiError.conflict(
  'Hóa đơn hoặc các lần hoàn trước không khớp. Cần đối soát thủ công trước khi hoàn tiếp.',
  'SALES_RETURN_RECONCILIATION_REQUIRED'
);

// Null denotes pre-activation history without verifiable receipts, not 0 VND.
function refundableEvidence(order:{paidAt:Date|null;createdAt:Date}, credit:{directReceived:number;depositApplied:number;refunded:number}, activatedAt:Date|null) {
  const received = credit.directReceived + credit.depositApplied;
  return received > 0 || (activatedAt !== null && (order.paidAt ?? order.createdAt) >= activatedAt)
    ? Math.max(0, received - credit.refunded) : null;
}
type RefundHistory = { quantity: number; amount: number };
function collectRefundHistory(returns: Array<{ refundedAmount: number; lines: Array<{ orderItemId: number; quantity: number; lineAmount: number }> }>) {
  const byItem = new Map<number, RefundHistory>();
  for (const row of returns) {
    if (row.lines.reduce((sum, line) => sum + line.lineAmount, 0) !== row.refundedAmount) return null;
    for (const line of row.lines) {
      if (line.quantity <= 0 || line.lineAmount < 0) return null;
      const previous = byItem.get(line.orderItemId) ?? { quantity: 0, amount: 0 };
      byItem.set(line.orderItemId, { quantity: previous.quantity + line.quantity, amount: previous.amount + line.lineAmount });
    }
  }
  return byItem;
}

function isRefundHistoryConsistent(invoice: RefundInvoice, allocation: Map<number, number>, history: Map<number, RefundHistory>) {
  return [...history].every(([id, { quantity, amount }]) => {
    const line = invoice.items.find(item => item.id === id);
    const value = allocation.get(id);
    return line && value !== undefined && quantity <= line.quantity && amount === cumulativeRefund(value, quantity, line.quantity);
  });
}

export class SalesReturnService {
  static async candidates(query: SalesReturnCandidateQuery) {
    const prisma = await getPrisma();
    const orders = await prisma.order.findMany({ where: orderWhere(query), include: { table: { select: { tableNumber: true } }, items: { include: { menuItem: { select: { sku: true, name: true } } }, orderBy: { id: 'asc' } }, returns: { where: { status: OrderReturnStatus.COMPLETED }, include: { lines: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    const items = orders.map(order => {
      const history = collectRefundHistory(order.returns);
      const allocation = invoiceRefundAllocation(order);
      const refundReviewRequired = !history || !allocation || !isRefundHistoryConsistent(order, allocation, history);
      const remainingItems = order.items.map(item => {
        const returnedQuantity = history?.get(item.id)?.quantity ?? 0;
        const refundableSubtotal = allocation?.get(item.id) ?? 0;
        return {
          orderItemId: item.id, menuItemId: item.menuItemId, sku: item.menuItem.sku, menuItemName: item.menuItem.name,
          soldQuantity: item.quantity, returnedQuantity, remainingQuantity: item.quantity - returnedQuantity,
          unitPrice: item.quantity ? Math.floor(refundableSubtotal / item.quantity) : 0, subtotal: item.subtotal, refundableSubtotal,
        };
      }).filter(item => item.remainingQuantity > 0);
      return { orderId: order.id, code: order.code, createdAt: order.createdAt, orderType: order.orderType, tableNumber: order.table?.tableNumber ?? null, customerName: null, finalAmount: order.finalAmount, refundReviewRequired, remainingItems };
    }).filter(order => order.remainingItems.length > 0);
    const start = (query.page - 1) * query.pageSize;
    const page = items.slice(start, start + query.pageSize);
    const ids = new Set(page.map(o=>o.orderId));
    const heads = new Map(orders.filter(o=>ids.has(o.id)).map(o=>[o.id,o]));
    const [credits,setting] = await Promise.all([
      collectInvoiceCredits(prisma,[...heads.values()],true),
      prisma.cashbookSetting.findUnique({where:{id:1},select:{activatedAt:true}})
    ]);
    const withEvidence = page.map(o=>({...o, verifiedRefundRemaining:refundableEvidence(heads.get(o.orderId)!,credits.get(o.orderId)!,setting?.activatedAt ?? null)}));
    return { items: withEvidence, pagination: { page: query.page, pageSize: query.pageSize, totalRows: items.length, totalPages: Math.max(1, Math.ceil(items.length / query.pageSize)) } };
  }

  static async list(query: SalesReturnQuery) {
    const prisma = await getPrisma(); const where = baseWhere(query);
    if (query.statuses) where.status = { in: query.statuses };
    const [totalRows, rows, aggregate] = await Promise.all([
      prisma.orderReturn.count({ where }), prisma.orderReturn.findMany({ where, include: returnInclude, orderBy: [{ returnedAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      prisma.orderReturn.aggregate({ where, _sum: { totalRefundDue: true, refundedAmount: true } })
    ]);
    return { items: rows.map(row => toDto(row)), pagination: { page: query.page, pageSize: query.pageSize, totalRows, totalPages: Math.max(1, Math.ceil(totalRows / query.pageSize)) }, summary: { totalRefundDue: aggregate._sum.totalRefundDue ?? 0, totalRefunded: aggregate._sum.refundedAmount ?? 0 } };
  }

  static async detail(id: number, showIngredientDetails = false) {
    const prisma = await getPrisma();
    return prisma.$transaction(async tx => {
      const row = await tx.orderReturn.findUnique({where:{ id },include:returnInclude});
      if (!row) throw ApiError.notFound('Phiếu trả hàng không tồn tại');
      const sourceType = 'SALES_RETURN_REFUND' as const;
      const [decision, candidates, movements] = await Promise.all([
        readPersistedInventoryDecision(tx,id),
        tx.cashVoucher.findMany({where:{OR:[{sourceType,sourceTransactionId:id},{sourceKey:sourceTransactionKey(sourceType,id)}]}, select:{id:true, code:true, sourceType:true, sourceKey:true, sourceTransactionId:true}}),
        tx.inventoryTransaction.findMany({where:{orderReturnId:id,type:'SALES_RETURN'},orderBy:{id:'asc'},select:{id:true,ingredientId:true,quantity:true,createdAt:true,ingredient:{select:{name:true,unit:true}}}})
      ]);
      const v=candidates.length === 1 && candidates[0].sourceType === sourceType && voucherSourceId(candidates[0]) === id ? candidates[0] : null;
      return {...toDto(row,decision), trace:{
        voucher:v ? {id:v.id,code:v.code} : null,
        stockMovementCount:movements.length,
        stockMovements:showIngredientDetails ? movements.map(m=>({id:m.id,ingredientId:m.ingredientId,quantity:m.quantity,ingredientName:m.ingredient.name,unit:m.ingredient.unit,occurredAt:m.createdAt})) : undefined
      }};
    }, {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }

  static async exportRows(query: SalesReturnQuery): Promise<SalesReturnExportRow[]> { const prisma = await getPrisma(); const where = baseWhere(query); if (query.statuses) where.status = { in: query.statuses }; const rows = await prisma.orderReturn.findMany({ where, include: returnInclude, orderBy: [{ returnedAt: 'desc' }, { id: 'desc' }] }); return rows.map(row => ({ returnCode: row.returnCode, orderCode: row.order.code, returnedAt: row.returnedAt.toISOString(), tableNumber: row.order.table?.tableNumber ?? null, customerName: null, totalRefundDue: row.totalRefundDue, refundedAmount: row.refundedAmount, status: row.status })); }

  static async create(input: SalesReturnCreateInput, actor: Actor, idempotencyKey: string) {
    const prisma = await getPrisma();
    const cancelUnserved = input.cancelUnserved === true;
    if (cancelUnserved && actor.role !== 'ADMIN') throw ApiError.forbidden('Chỉ quản trị viên được dừng phục vụ và hoàn tiền.');
    if (cancelUnserved && (!input.note || input.note.trim().length < 3)) throw ApiError.badRequest('Cần ghi lý do dừng phục vụ.');
    const initial = cancelUnserved ? await prisma.order.findUnique({ where: { id: input.orderId }, select: { tableId: true } }) : null;
    const requestDigest = createHash('sha256').update(JSON.stringify({
      orderId: input.orderId,
      lines: [...input.lines].sort((a, b) => a.orderItemId - b.orderItemId),
      refundMethod: input.refundMethod,
      financialAccountId: input.financialAccountId ?? null,
      refundedAmount: input.refundedAmount ?? null,
      ...(cancelUnserved ? { cancelUnserved, inventoryDisposition: input.inventoryDisposition ?? null, inventoryDispositions: input.inventoryDispositions ? [...input.inventoryDispositions].sort((a,b)=>a.orderItemId-b.orderItemId) : null } : {}),
      note: input.note ?? null
    }), 'utf8').digest('hex');
    const outcome = await prisma.$transaction(async tx => {
      if (initial?.tableId) await tx.$queryRaw`SELECT id FROM DiningTable WHERE id = ${initial.tableId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${input.orderId} FOR UPDATE`;
      const replay = await tx.orderReturn.findFirst({ where: { createdByUserId: actor.id, idempotencyKey }, include: returnInclude });
      if (replay) {
        if (replay.requestDigest !== requestDigest) throw ApiError.conflict('Idempotency-Key đã được dùng cho yêu cầu trả hàng khác.', 'SALES_RETURN_IDEMPOTENCY_KEY_REUSED');
        return {
          row: replay, ingredientIds: [] as number[], menuChanges: [] as Array<{ menuItemId: number; stockQuantity: number; trackStock: boolean; isAvailable: boolean }>,
          voucher: null, inventoryReversal: await readPersistedInventoryDecision(tx, replay.id), replayed: true
        };
      }
      const order = await tx.order.findUnique({ where: { id: input.orderId }, include: { items: { include: { menuItem: true } }, returns: { where: { status: OrderReturnStatus.COMPLETED }, include: { lines: true } }, table: true } });
      if (!order) throw ApiError.notFound('Hóa đơn không tồn tại');
      if (order.paymentStatus !== PaymentStatus.PAID || (cancelUnserved
        ? !['PENDING', 'PREPARING', 'READY'].includes(order.status)
        : order.status !== OrderStatus.COMPLETED)) throw ApiError.conflict('Đơn không đủ điều kiện hoàn tiền hoặc đã dừng phục vụ.');
      if (cancelUnserved && order.tableId !== initial?.tableId) throw ApiError.conflict('Đơn đã chuyển bàn, vui lòng tải lại.');
      if (cancelUnserved && (order.returns.length || input.lines.length !== order.items.length ||
        order.items.some(item => !input.lines.some(line => line.orderItemId === item.id && line.quantity === item.quantity)))) {
        throw ApiError.conflict('Dừng phục vụ cần hoàn toàn bộ đơn chưa có phiếu trả trước đó.');
      }
      const itemIds = input.lines.map(line => line.orderItemId);
      const sourceItems = order.items.filter(item => itemIds.includes(item.id));
      if (sourceItems.length !== itemIds.length) throw ApiError.badRequest('Có dòng món không thuộc hóa đơn được chọn');
      const allocation = invoiceRefundAllocation(order, cancelUnserved);
      const history = collectRefundHistory(order.returns);
      if (!allocation || !history || !isRefundHistoryConsistent(order, allocation, history)) throw reconciliationRequired();
      const lines = input.lines.map(inputLine => {
        const item = sourceItems.find(source => source.id === inputLine.orderItemId)!;
        const returned = history.get(item.id)?.quantity ?? 0;
        if (inputLine.expectedRemainingQuantity !== undefined && item.quantity - returned !== inputLine.expectedRemainingQuantity) {
          throw ApiError.conflict('Số lượng còn được trả đã đổi. Tải lại hóa đơn trước khi hoàn.');
        }
        if (returned + inputLine.quantity > item.quantity) throw ApiError.conflict(`Số lượng trả món ${item.menuItem.name} vượt số lượng còn được trả`);
        const lineTotal = allocation.get(item.id)!;
        const lineAmount = cumulativeRefund(lineTotal, returned + inputLine.quantity, item.quantity) - cumulativeRefund(lineTotal, returned, item.quantity);
        return { orderItemId: item.id, menuItemId: item.menuItemId, menuItemSku: item.menuItem.sku, menuItemName: item.menuItem.name, quantity: inputLine.quantity, unitPrice: Math.floor(lineAmount / inputLine.quantity), lineAmount,
          finishedStockRestoredQuantity: finishedUnitsToReturn(item, inputLine.quantity) };
      });
      const totalRefundDue = lines.reduce((sum, line) => sum + line.lineAmount, 0); const refundedAmount = input.refundedAmount ?? totalRefundDue;
      if (cancelUnserved && totalRefundDue !== order.finalAmount) throw reconciliationRequired();
      if (order.returns.reduce((sum, row) => sum + row.refundedAmount, refundedAmount) > order.finalAmount - (cancelUnserved ? 0 : order.deliveryFee)) throw reconciliationRequired();
      if (refundedAmount !== totalRefundDue) throw ApiError.badRequest('Số tiền đã trả phải bằng số tiền hệ thống tính trong MVP');
      // A PAID flag is not a money source. For traceable sales never disburse more
      // than actual successful receipts + this invoice's allocated deposit less prior refunds.
      // Pre-cashbook legacy sales retain their existing review path; do not fabricate a receipt.
      if (refundedAmount > 0) {
        const [credits,setting] = await Promise.all([
          collectInvoiceCredits(tx,[order],true),
          tx.cashbookSetting.findUnique({where:{id:1},select:{activatedAt:true}})
        ]);
        const credit = credits.get(order.id)!;
        const remaining = refundableEvidence(order,credit,setting?.activatedAt ?? null);
        if (cancelUnserved && (!setting?.activatedAt || remaining === null)) throw ApiError.conflict('Cần kích hoạt Sổ quỹ và đối soát đủ chứng từ thu trước khi hoàn đơn chưa phục vụ.');
        if (remaining !== null && refundedAmount > remaining) {
          throw ApiError.conflict('Tiền hoàn vượt số đã thu có chứng từ sau khi trừ các lần hoàn trước. Cần đối soát hóa đơn.', 'SALES_RETURN_EXCEEDS_VERIFIED_CREDIT');
        }
      }
      const completedAt = new Date();
      const financialAccountId = refundedAmount > 0
        ? await resolveCashbookAccountForPayment(tx, input.refundMethod, input.financialAccountId)
        : null;
      const created = await tx.orderReturn.create({ data: { returnCode: 'PENDING-' + randomUUID(), orderId: order.id, totalRefundDue, refundedAmount, refundMethod: input.refundMethod, financialAccountId, idempotencyKey, requestDigest, note: input.note ?? null, createdByUserId: actor.id, createdByName: actor.name ?? null, completedAt, lines: { create: lines } }, include: returnInclude });
      const saved = await tx.orderReturn.update({ where: { id: created.id }, data: { returnCode: 'THD' + String(created.id).padStart(6, '0') }, include: returnInclude });
      let voucher = null;
      if (financialAccountId !== null && refundedAmount > 0) {
        const category = await tx.cashFlowCategory.findUniqueOrThrow({ where: { code: 'CUSTOMER_REFUND' } });
        voucher = await CashbookPostingService.post(tx, {
          direction: 'PAYMENT', amount: refundedAmount, accountId: financialAccountId, categoryId: category.id,
          paymentMethod: input.refundMethod, occurredAt: completedAt, sourceType: 'SALES_RETURN_REFUND',
          sourceTransactionId: saved.id, sourceCode: saved.returnCode,
          counterpartyType: order.customerId ? 'CUSTOMER' : null, counterpartyId: order.customerId ?? null,
          note: input.note ?? `Hoàn tiền trả hàng ${saved.returnCode}`
        }, { id: actor.id, name: actor.name ?? null, role: actor.role });
      }
      // Original ledger rows carry order-level provenance only. Never infer which
      // line consumed an ingredient in a multi-line legacy order from today's recipe.
      let inventoryReversal = manualInventoryReview('UNATTRIBUTED_ORDER');
      const ingredientIds: number[] = [];
      if (!cancelUnserved && order.items.length === 1) {
        const [deductions, priorReversals] = await Promise.all([
          tx.inventoryTransaction.findMany({
            where: { orderId: order.id, type: 'AUTO_DEDUCT' },
            select: { id: true, ingredientId: true, quantity: true, costAmount: true }
          }),
          order.returns.length ? tx.inventoryTransaction.findMany({
            where: { orderReturnId: { in: order.returns.map(row => row.id) }, type: 'SALES_RETURN' },
            select: { ingredientId: true, quantity: true, costAmount: true }
          }) : []
        ]);
        const item = order.items[0];
        const plan = planSingleLineInventoryReversal(
          item.quantity, history.get(item.id)?.quantity ?? 0, lines[0].quantity, deductions, priorReversals
        );
        inventoryReversal = plan.decision;
        // Sorted by ingredient ID in the planner; update only the quantities.
        for (const adjustment of plan.adjustments) {
          await tx.ingredient.update({
            where: { id: adjustment.ingredientId },
            data: { currentStock: { increment: adjustment.quantity } }
          });
          await tx.inventoryTransaction.create({ data: {
            ...adjustment, orderReturnId: saved.id, type: 'SALES_RETURN',
            note: 'Trả hàng bán ' + saved.returnCode, createdByUserId: actor.id
          } });
          ingredientIds.push(adjustment.ingredientId);
        }
      }
      const cancellation = cancelUnserved ? await settleCancellationInventory(tx, order, input.inventoryDisposition, input.note!, actor.id, input.inventoryDispositions) : null;
      const menuChanges = cancellation?.stockChanges ?? await addFinishedStock(tx, lines.map(line => ({ menuItemId: line.menuItemId, quantity: line.finishedStockRestoredQuantity })));
      if (cancellation) {
        ingredientIds.push(...cancellation.ingredientIds);
        inventoryReversal = { status:'CANCELLATION_SETTLED', disposition:cancellation.disposition, inventoryWasteId:cancellation.inventoryWasteId ?? null };
        for (const line of saved.lines) await tx.orderReturnLine.update({ where: { id: line.id }, data: {
          finishedStockRestoredQuantity: cancellation.restoredFinishedStockByLine.get(line.orderItemId) ?? null
        } });
        await recordOrderVoidCancellations(tx, order, { reason: input.note!, cancelledAt: completedAt, cancelledByUserId: actor.id,
          restoredMenuItemIds: menuChanges.map(change => change.menuItemId),
          restoredFinishedStockByLine: cancellation.restoredFinishedStockByLine, inventoryWasteId: cancellation.inventoryWasteId, wastedOrderItemIds: cancellation.wastedOrderItemIds });
      }
      await tx.auditLog.create({ data: {
        action: 'ORDER_RETURN_COMPLETED', targetType: 'OrderReturn', targetId: saved.id,
        actorId: actor.id, actorName: actor.name,
        metadata: { returnCode: saved.returnCode, orderId: order.id, totalRefundDue, lineCount: lines.length, inventoryReversal }
      } });
      const commission = await EmployeeCommissionRecognitionService.reverseReturn(tx, saved.id, actor);
      if (cancelUnserved) {
        await VouchersService.releaseOrderQuota(tx, order.voucherId);
        await tx.order.update({ where: { id: order.id }, data: { status: 'CANCELLED', cancelledAt: completedAt,
          voidedAt: completedAt, voidedByUserId: actor.id, voidReason: input.note } });
        if (order.tableId) await syncOrderTable(tx, order.tableId);
        await AuditService.logInTransaction(tx, { action: 'ORDER_VOIDED', targetType: 'Order', targetId: order.id,
          actorId: actor.id, actorName: actor.name, metadata: { reason: input.note, returnId: saved.id, refundedAmount, cancelUnserved: true } });
      }
      return { row: cancelUnserved ? await tx.orderReturn.findUniqueOrThrow({ where:{id:saved.id},include:returnInclude }) : saved, ingredientIds, menuChanges, voucher, commission, inventoryReversal, replayed: false };
    }, txOptions).catch(async error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const replay = await prisma.orderReturn.findFirst({ where: { createdByUserId: actor.id, idempotencyKey }, include: returnInclude });
        if (replay) {
          if (replay.requestDigest !== requestDigest) throw ApiError.conflict('Idempotency-Key đã được dùng cho yêu cầu trả hàng khác.', 'SALES_RETURN_IDEMPOTENCY_KEY_REUSED');
          return {
            row: replay, ingredientIds: [] as number[], menuChanges: [] as Array<{ menuItemId: number; stockQuantity: number; trackStock: boolean; isAvailable: boolean }>,
            voucher: null, commission: null, inventoryReversal: await readPersistedInventoryDecision(prisma, replay.id), replayed: true
          };
        }
      }
      return normalizeCashbookPersistenceError(error);
    });
    if (!outcome.replayed && outcome.ingredientIds.length) emitInventoryChanged({ sourceType: 'INGREDIENT', sourceIds: outcome.ingredientIds, reason: 'SALES_RETURN', updatedAt: outcome.row.updatedAt.toISOString() });
    if (!outcome.replayed && outcome.menuChanges.length) emitToAll('menu:stockChanged', { items: outcome.menuChanges });
    if (!outcome.replayed) emitToRoom('restaurant:cash-documents', 'order:returnCompleted', { returnId: outcome.row.id, orderId: outcome.row.orderId });
    if (!outcome.replayed && cancelUnserved) {
      emitInventoryChanged({ sourceType:'MENU_ITEM', sourceIds:[...new Set(outcome.row.lines.map(line=>line.menuItemId))], reason:'ORDER_VOIDED',updatedAt:new Date().toISOString() });
      emitToAll('order:statusChanged', { orderId: input.orderId, status: 'CANCELLED' });
      const updatedTable = initial?.tableId ? await prisma.diningTable.findUnique({ where: { id: initial.tableId } }) : null;
      if (updatedTable) emitToAll('table:statusChanged', { tableId: updatedTable.id, tableNumber: updatedTable.tableNumber,
        status: updatedTable.status, currentOrderId: updatedTable.currentOrderId });
    }
    if (!outcome.replayed && outcome.voucher) emitToAll('cashbook:changed', cashbookChangedEvent(outcome.voucher));
    if (!outcome.replayed && outcome.commission?.changed) emitToAll('employee-commission:changed', {
      revision: Date.now(), branchId: 1, reason: 'RETURN_REVERSED', affectedPlanIds: [], affectedEmployeeIds: [],
      affectedOrderItemIds: outcome.commission.orderItemIds, updatedAt: new Date().toISOString()
    });
    return toDto(outcome.row, outcome.inventoryReversal);
  }
}
