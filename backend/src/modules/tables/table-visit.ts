import type { Prisma } from '@prisma/client';
import { collectInvoiceCredits } from '../cashbook/sales-reconciliation.service';
import { depositBalance } from '../reservations/reservation-deposit-balance';

/** Read inside the caller's snapshot; scope receipt history by visit, never by table alone. */
export async function withTableVisits<T extends { id: number; currentSessionId?: string | null }>(client: Prisma.TransactionClient, tables: T[]) {
  const visits = tables.filter(table => table.currentSessionId);
  if (!visits.length) return tables.map(table => ({ ...table, visitOrders: [], visitSummary: null }));
  const orders = await client.order.findMany({
    where: { OR: visits.map(table => ({ tableId: table.id, tableSessionId: table.currentSessionId! })) },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: {
      items: { include: { menuItem: { select: { name: true } } } }
    }
  });
  const credits = await collectInvoiceCredits(client, orders, true);
  const reservationIds = [...new Set(orders.flatMap(order => order.reservationId ? [order.reservationId] : []))];
  const reservations = reservationIds.length ? await client.reservation.findMany({
    where: { id: { in: reservationIds }, status: 'CHECKED_IN' },
    select: { id: true, tableId: true, customerId: true, transactions: { select: { type: true, status: true, amount: true } } }
  }) : [];
  return tables.map(table => {
    const visitOrders = orders.filter(order => order.tableId === table.id && order.tableSessionId === table.currentSessionId);
    const visitSummary = visitOrders.reduce((sum, order) => {
      const credit = credits.get(order.id)!;
      const received = credit.directReceived + credit.depositApplied;
      const refunded = credit.refunded;
      sum.refundedAmount += refunded;
      sum.settledAmount += Math.max(0, received - refunded);
      if (order.paymentStatus === 'PAID') sum.unverifiedPaidAmount += Math.max(0, order.finalAmount - received);
      if (order.status !== 'CANCELLED' && ['UNPAID', 'WAITING_CONFIRMATION'].includes(order.paymentStatus)) {
        const outstanding = Math.max(0, order.finalAmount - received);
        sum.outstandingAmount += outstanding;
        if (order.paymentStatus === 'WAITING_CONFIRMATION') sum.pendingConfirmationAmount += outstanding;
      }
      return sum;
    }, { settledAmount: 0, refundedAmount: 0, outstandingAmount: 0, pendingConfirmationAmount: 0, unverifiedPaidAmount: 0 });
    const availableDepositCredit = reservations.filter(reservation => reservation.tableId === table.id).reduce((sum, reservation) => {
      const eligible = visitOrders.filter(order => order.reservationId === reservation.id && order.customerId === reservation.customerId &&
        order.status !== 'CANCELLED' && ['UNPAID', 'WAITING_CONFIRMATION'].includes(order.paymentStatus));
      const due = eligible.reduce((amount, order) => {
        const credit = credits.get(order.id)!;
        return amount + Math.max(0, order.finalAmount - credit.directReceived - credit.depositApplied);
      }, 0);
      return sum + Math.min(due, Math.max(0, depositBalance(reservation.transactions).available));
    }, 0);
    return { ...table, visitOrders: visitOrders.map(({ items, ...order }) => ({ ...order,
      items: items.map(({ menuItem, ...item }) => ({ ...item, menuItemName: menuItem.name }))
    })), visitSummary: table.currentSessionId ? { ...visitSummary, availableDepositCredit,
      collectionEstimate: Math.max(0, visitSummary.outstandingAmount - availableDepositCredit) } : null };
  });
}
