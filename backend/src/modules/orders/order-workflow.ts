import type { Order, Prisma } from '@prisma/client';

const prepaidOrderTypes = ['DINE_IN', 'TAKE_AWAY'] as const;
type WorkflowOrder = Pick<Order, 'status' | 'paymentStatus' | 'orderType' | 'payLaterAuthorized'>;
export const kitchenVisibleOrders: Prisma.OrderWhereInput = {
  status: { not: 'CANCELLED' }, paymentStatus: { in: ['UNPAID', 'PAID'] },
  OR: [
    { status: { not: 'PENDING' } },
    { orderType: { notIn: [...prepaidOrderTypes] } },
    { paymentStatus: 'PAID' },
    { payLaterAuthorized: true },
  ],
};
export function isKitchenReady(order: WorkflowOrder) {
  return order.status !== 'CANCELLED' && ['UNPAID', 'PAID'].includes(order.paymentStatus) &&
    (order.status !== 'PENDING' ||
      !prepaidOrderTypes.some(type => type === order.orderType) ||
      order.paymentStatus === 'PAID' || order.payLaterAuthorized);
}

export function orderFulfillmentCapabilities(order: WorkflowOrder & Pick<Order, 'createdByUserId' | 'reservationId' | 'deliveryFeePaid'> & { parentOrderId?: number | null; _count?: { addonOrders: number } }) {
  const openPosOrder = order.createdByUserId !== null && order.reservationId === null &&
    ['PENDING', 'PREPARING', 'READY'].includes(order.status) && ['UNPAID', 'PAID'].includes(order.paymentStatus);
  const linked = !!order.parentOrderId || !!order._count?.addonOrders;
  return {
    canMoveTable: openPosOrder && !linked && order.orderType === 'DINE_IN',
    canChangeType: openPosOrder && !linked && order.status === 'PENDING' && order.paymentStatus === 'UNPAID' &&
      !order.payLaterAuthorized && order.deliveryFeePaid === 0
  };
}
export const activeTableOrders: Prisma.OrderWhereInput = {
  status: { not: 'CANCELLED' }, paymentStatus: { in: ['UNPAID', 'PAID'] },
  AND: [
    { OR: [{ createdByUserId: { not: null } }, { reservationId: null }, { paymentStatus: 'PAID' }, { payLaterAuthorized: true }] },
    { OR: [{ status: { not: 'COMPLETED' } }, { paymentStatus: { not: 'PAID' } }] },
  ],
};
export const tableBlockingOrders: Prisma.OrderWhereInput = {
  status: { not: 'CANCELLED' },
  OR: [activeTableOrders, { paymentStatus: { in: ['UNPAID', 'WAITING_CONFIRMATION'] } }]
};
export async function syncOrderTable(tx: Prisma.TransactionClient, tableId: number, releaseIfEmpty = false) {
  const table = await tx.diningTable.findUniqueOrThrow({ where: { id: tableId } });
  const active = await tx.order.findFirst({
    where: { tableId, ...activeTableOrders }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true },
  });
  const canRelease = !active && releaseIfEmpty && table.status === 'OCCUPIED' && !await tx.order.findFirst({
    where: { tableId, ...tableBlockingOrders }, select: { id: true }
  });
  const status = active ? 'OCCUPIED' as const : canRelease ? 'AVAILABLE' as const : table.status;
  const currentOrderId = active?.id ?? null;
  await tx.diningTable.update({ where: { id: tableId }, data: { status, currentOrderId, ...(canRelease ? { currentSessionId: null } : {}) } });
  return { tableId, tableNumber: table.tableNumber, status, currentOrderId };
}
