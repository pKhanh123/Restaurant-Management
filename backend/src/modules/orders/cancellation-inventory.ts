import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { ApiError } from '../../lib/api-error';
import { lockCurrentIngredients } from '../inventory/ingredient-stock-lock';
import { addFinishedStock, finishedUnitsToReturn, type FinishedStockLine } from './order-finished-stock';
import { AuditService } from '../audit/audit.service';

/** The order is already locked by the caller. Never apply today's recipe to reverse an old sale. */
export async function settleCancellationInventory(tx: Prisma.TransactionClient,
  order: { id: number; status: string; items: FinishedStockLine[] },
  disposition: 'RESTOCK' | 'DISCARD' | undefined, reason: string, actorId?: number,
  lineDispositions?: Array<{ orderItemId: number; disposition: 'RESTOCK' | 'DISCARD' }>) {
  const choices = new Map(lineDispositions?.map(line => [line.orderItemId, line.disposition]));
  if ((lineDispositions && choices.size !== lineDispositions.length) || [...choices.keys()].some(id => !order.items.some(item=>item.id===id))) throw ApiError.badRequest('Quyết định kho có dòng món trùng hoặc không thuộc đơn.');
  if (order.status !== 'PENDING' && !disposition && order.items.some(item=>!choices.has(item.id))) {
    throw ApiError.badRequest('Món đã bắt đầu làm: cần xác nhận nhập lại hàng còn dùng được hoặc ghi hao hụt.');
  }
  const wastedOrderItemIds = order.items.filter(item=>(choices.get(item.id) ?? disposition ?? 'RESTOCK') === 'DISCARD').map(item=>item.id);
  const discarded = new Set(wastedOrderItemIds);
  const deductions = await tx.inventoryTransaction.findMany({ where: { orderId: order.id, type: 'AUTO_DEDUCT' } });
  if (deductions.some(row=>!Number.isFinite(row.quantity) || row.quantity>=0 || !Number.isSafeInteger(row.costAmount) || row.costAmount<0)) {
    throw ApiError.conflict('Lịch sử xuất nguyên liệu không hợp lệ, cần đối soát trước khi xử lý kho.');
  }
  const mixed = discarded.size > 0 && discarded.size < order.items.length;
  if (mixed && deductions.some(row=>row.orderItemId===null)) throw ApiError.conflict('Lịch sử xuất nguyên liệu chưa gắn dòng món. Cần đối soát hoặc chọn một cách xử lý cho toàn đơn.');
  const wasteDeductions = deductions.filter(row=>row.orderItemId===null ? discarded.size===order.items.length : discarded.has(row.orderItemId));
  const restoreDeductions = deductions.filter(row=>!wasteDeductions.includes(row));
  const restoredFinishedStockByLine = new Map(order.items.map(item => [item.id,
    discarded.has(item.id) ? 0 : finishedUnitsToReturn(item, item.quantity)] as const));
  const stockChanges = await addFinishedStock(tx, order.items.map(item => ({
    menuItemId: item.menuItemId, quantity: restoredFinishedStockByLine.get(item.id) ?? null
  })));
  const ingredientIds = [...new Set(deductions.map(row => row.ingredientId))].sort((a, b) => a-b);
  const ingredients = await lockCurrentIngredients(tx, ingredientIds);
  let inventoryWasteId: number | undefined;
  if (discarded.size) {
    const waste = await tx.inventoryWaste.create({ data: {
      wasteCode: `ORDER-${order.id}-${randomUUID().slice(0,8)}`, status: 'COMPLETED', reasonCode: 'OTHER',
      completedAt: new Date(), note: `Hủy đơn #${order.id}, dòng ${wastedOrderItemIds.join(",")}: ${reason}`.slice(0,1000), createdByUserId: actorId,
      completedByUserId: actorId, totalValue: wasteDeductions.reduce((sum, row) => sum + row.costAmount, 0),
      lines: { create: ingredientIds.filter(id=>wasteDeductions.some(row=>row.ingredientId===id)).map(ingredientId => {
        const ingredient = ingredients.get(ingredientId)!;
        const rows = wasteDeductions.filter(row => row.ingredientId === ingredientId);
        const quantity = rows.reduce((sum, row) => sum + Math.abs(row.quantity), 0);
        const lineValue = rows.reduce((sum, row) => sum + row.costAmount, 0);
        return { ingredientId, ingredientName: ingredient.name, ingredientSku: ingredient.sku, unit: ingredient.unit,
          systemQuantity: ingredient.currentStock, quantity, costPerUnit: Math.round(lineValue / quantity), lineValue };
      }) }
    } });
    inventoryWasteId = waste.id;
    await AuditService.logInTransaction(tx, { action:'INVENTORY_WASTE_COMPLETED', targetType:'InventoryWaste', targetId:waste.id,
      actorId, metadata:{ orderId:order.id, reason, discardedOrderItemIds:wastedOrderItemIds, alreadyDeducted:true,
        sourceTransactionIds:wasteDeductions.map(row=>row.id) } });
    // Keep the posted quantity, cost, timestamp and type intact; attach the waste evidence only.
    await tx.inventoryTransaction.updateMany({ where: { id: { in: wasteDeductions.map(row=>row.id) } },
      data: { inventoryWasteId: waste.id } });
  }
  if (restoreDeductions.length) {
    for (const row of restoreDeductions) {
      await tx.ingredient.update({ where: { id: row.ingredientId }, data: { currentStock: { increment: Math.abs(row.quantity) } } });
      await tx.inventoryTransaction.create({ data: { ingredientId: row.ingredientId, orderId: order.id,
        orderItemId: row.orderItemId, type: 'VOID_RESTORE', quantity: Math.abs(row.quantity), costAmount: row.costAmount,
        createdByUserId: actorId, note: reason } });
    }
  }
  return { stockChanges, restoredFinishedStockByLine, inventoryWasteId, ingredientIds, wastedOrderItemIds,
    disposition: mixed ? 'MIXED' as const : discarded.size ? 'DISCARD' as const : 'RESTOCK' as const };
}
