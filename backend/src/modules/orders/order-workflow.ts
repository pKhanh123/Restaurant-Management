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
export const activeTableOrders: Prisma.OrderWhereInput = {
  status: { not: 'CANCELLED' }, paymentStatus: { in: ['UNPAID', 'PAID'] },
  AND: [
    { OR: [{ createdByUserId: { not: null } }, { reservationId: null }, { paymentStatus: 'PAID' }, { payLaterAuthorized: true }] },
    { OR: [{ status: { not: 'COMPLETED' } }, { paymentStatus: { not: 'PAID' } }] },
  ],
};
export async function syncOrderTable(tx: Prisma.TransactionClient, tableId: number) {
  const table = await tx.diningTable.findUniqueOrThrow({ where: { id: tableId } });
  const active = await tx.order.findFirst({
    where: { tableId, ...activeTableOrders }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true },
  });
  const status = active ? 'OCCUPIED' as const :
    table.status;
  const currentOrderId = active?.id ?? null;
  await tx.diningTable.update({ where: { id: tableId }, data: { status, currentOrderId } });
  return { tableId, tableNumber: table.tableNumber, status, currentOrderId };
}
