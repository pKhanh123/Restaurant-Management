import type { Order, Prisma } from '@prisma/client';

type WorkflowOrder = Pick<Order, 'status' | 'paymentStatus' | 'createdByUserId' | 'reservationId' | 'payLaterAuthorized'>;
export const kitchenVisibleOrders: Prisma.OrderWhereInput = {
  status: { not: 'CANCELLED' }, paymentStatus: { in: ['UNPAID', 'PAID'] },
  OR: [{ createdByUserId: { not: null } }, { reservationId: null }, { paymentStatus: 'PAID' }, { payLaterAuthorized: true }],
};
export function isKitchenReady(order: WorkflowOrder) {
  return order.status !== 'CANCELLED' && ['UNPAID', 'PAID'].includes(order.paymentStatus) &&
    (order.createdByUserId !== null || order.reservationId === null || order.paymentStatus === 'PAID' || order.payLaterAuthorized);
}
export const activeTableOrders: Prisma.OrderWhereInput = {
  AND: [kitchenVisibleOrders, { OR: [{ status: { not: 'COMPLETED' } }, { paymentStatus: { not: 'PAID' } }] }],
};
export async function syncOrderTable(tx: Prisma.TransactionClient, tableId: number) {
  const table = await tx.diningTable.findUniqueOrThrow({ where: { id: tableId } });
  const active = await tx.order.findFirst({
    where: { tableId, ...activeTableOrders }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true },
  });
  const status = active ? 'OCCUPIED' as const :
    table.status === 'DIRTY' || table.status === 'NEED_CLEANING' ? table.status : 'AVAILABLE' as const;
  const currentOrderId = active?.id ?? null;
  await tx.diningTable.update({ where: { id: tableId }, data: { status, currentOrderId } });
  return { tableId, tableNumber: table.tableNumber, status, currentOrderId };
}
