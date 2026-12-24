import { Prisma, PrismaClient, Role } from '@prisma/client';
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';
import { kitchenVisibleOrders } from '../orders/order-workflow';

/** Stable sources only: a payment/return row belongs to an order by FK, never by a note or matching BOM. */
export async function readOrderKitchenStockTrace(orderId: number, role: Role, db: PrismaClient = prisma) {
  if (!Number.isSafeInteger(orderId) || orderId < 1 || orderId > 2147483647) throw ApiError.badRequest('Mã đơn không hợp lệ');
  if (role !== 'ADMIN' && role !== 'CASHIER' && role !== 'KITCHEN') throw ApiError.forbidden('Không đủ quyền xem đơn');
  return db.$transaction(async tx => {
    const order = await tx.order.findFirst({
      where: { id: orderId, ...(role === 'KITCHEN' ? { AND: [kitchenVisibleOrders, { status: { in: ['PENDING', 'PREPARING', 'READY'] } }] } : {}) },
      select: {
        id: true, code: true, status: true, createdAt: true, paidAt: true, preparingAt: true, readyAt: true,
        completedAt: true, cancelledAt: true, voidedAt: true, voidReason: true,
        ...(role !== 'KITCHEN' ? {
          items: { orderBy: { id: 'asc' as const }, select: {
            id: true, finishedStockHeldQuantity: true, finishedStockHeldAt: true,
            menuItem: { select: { name: true } },
          } },
          returns: { where: { status: 'COMPLETED' as const }, orderBy: { id: 'asc' as const }, select: {
            id: true, returnCode: true, completedAt: true, lines: { orderBy: { id: 'asc' as const }, select: {
              id: true, orderItemId: true, menuItemName: true, finishedStockRestoredQuantity: true,
            } },
          } },
        } : {}),
        itemCancellations: { orderBy: [{ cancelledAt: 'asc' }, { id: 'asc' }], select: {
          id: true, orderItemId: true, menuItemName: true, quantity: true, reason: true, cancelledAt: true,
          preparationStateSnapshot: true, inventoryEffect: true,
          ...(role !== 'KITCHEN' ? { finishedStockRestoredQuantity: true } : {}),
          inventoryWaste: { select: { id: true, wasteCode: true, status: true, _count: { select: { inventoryTransactions: true } } } },
        } },
      },
    });
    if (!order) throw ApiError.notFound('Không tìm thấy đơn trong phạm vi được xem');
    const where: Prisma.InventoryTransactionWhereInput = { OR: [{ orderId }, { orderReturn: { orderId } }] };
    const movements = role === 'ADMIN'
      ? await tx.inventoryTransaction.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: {
        id: true, type: true, quantity: true, createdAt: true, ingredientId: true,
        ingredient: { select: { name: true, unit: true } }, orderReturnId: true,
      } })
      : null;
    const movementCount = movements?.length ?? await tx.inventoryTransaction.count({ where });
    const { items, returns, ...trace } = order;
    return { ...trace, movements, movementCount,
      finishedStock: role === 'KITCHEN' ? null : { items, returns },
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function orderKitchenStockTrace(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw ApiError.unauthorized('Yêu cầu đăng nhập');
    if (!/^[1-9]\d*$/.test(String(req.params.id))) throw ApiError.badRequest('Mã đơn không hợp lệ');
    const data = await readOrderKitchenStockTrace(Number(req.params.id), req.user.role);
    res.status(200).json({ data });
  } catch (error) { next(error); }
}
