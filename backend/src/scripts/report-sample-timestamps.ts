import { prisma } from '../config/prisma';

/** Fixture-only: retime the NEW document and its linked facts as one unit. Never expose as an API. */
export async function retimeReportSampleOrder(id: number, clock: {
  created: Date; paid: Date; preparing: Date; ready: Date; completed: Date; returned: Date;
}) {
  return prisma.$transaction(async tx => {
    const order = await tx.order.findUniqueOrThrow({ where: { id }, include: { returns: true } });
    if (!order.code.startsWith('SYN-RPT-')) throw new Error('Cannot retime a non-report fixture order.');
    const last = order.status === 'CANCELLED' ? clock.returned : new Date(Math.max(clock.completed.getTime(), clock.paid.getTime()));
    await tx.order.update({ where: { id }, data: {
      createdAt: clock.created, paidAt: order.paidAt ? clock.paid : null,
      preparingAt: order.preparingAt ? clock.preparing : null, readyAt: order.readyAt ? clock.ready : null,
      completedAt: order.completedAt ? clock.completed : null,
      cancelledAt: order.cancelledAt ? last : null, voidedAt: order.voidedAt ? last : null,
      ingredientsDeductedAt: order.ingredientsDeductedAt ? new Date(Math.min(clock.paid.getTime(), clock.preparing.getTime())) : null,
      updatedAt: last
    } });
    await tx.orderItem.updateMany({ where: { orderId: id }, data: { createdAt: clock.created, updatedAt: last } });
    await tx.orderPaymentTransaction.updateMany({ where: { orderId: id }, data: { createdAt: clock.paid, confirmedAt: clock.paid } });
    const payments = await tx.orderPaymentTransaction.findMany({ where: { orderId: id }, select: { id: true } });
    await tx.cashVoucher.updateMany({ where: { sourceType: 'ORDER_PAYMENT', sourceTransactionId: { in: payments.map(row => row.id) } },
      data: { occurredAt: clock.paid, createdAt: clock.paid, updatedAt: clock.paid } });
    for (const row of order.returns) {
      const code = `SYN-RPT-TH-${id}`;
      await tx.orderReturn.update({ where: { id: row.id }, data: { returnCode: code, returnedAt: clock.returned, completedAt: clock.returned,
        createdAt: clock.returned, updatedAt: clock.returned } });
      await tx.orderReturnLine.updateMany({ where: { orderReturnId: row.id }, data: { createdAt: clock.returned } });
      await tx.cashVoucher.updateMany({ where: { sourceType: 'SALES_RETURN_REFUND', sourceTransactionId: row.id },
        data: { sourceCode: code, occurredAt: clock.returned, createdAt: clock.returned, updatedAt: clock.returned } });
    }
    await tx.inventoryTransaction.updateMany({ where: { orderId: id, type: 'AUTO_DEDUCT' },
      data: { createdAt: new Date(Math.min(clock.paid.getTime(), clock.preparing.getTime())) } });
    await tx.inventoryTransaction.updateMany({ where: { OR: [{ orderId: id, type: { not: 'AUTO_DEDUCT' } }, { orderReturnId: { in: order.returns.map(row => row.id) } }] }, data: { createdAt: clock.returned } });
    await tx.orderItemCancellation.updateMany({ where: { orderId: id }, data: { cancelledAt: last, createdAt: last } });
    const wasteIds = (await tx.orderItemCancellation.findMany({ where: { orderId: id, inventoryWasteId: { not: null } }, select: { inventoryWasteId: true } })).map(row => row.inventoryWasteId!);
    await tx.inventoryWaste.updateMany({ where: { id: { in: wasteIds } }, data: { wastedAt: last, completedAt: last, createdAt: last, updatedAt: last } });
    await tx.inventoryTransaction.updateMany({ where: { inventoryWasteId: { in: wasteIds } }, data: { createdAt: last } });
    if (order.reservationId) {
      const depositAt = new Date(clock.created.getTime() - 86_400_000);
      await tx.reservation.update({ where: { id: order.reservationId }, data: { createdAt: depositAt,
        scheduledAt: clock.created, paymentDeclaredAt: depositAt, checkedInAt: clock.created, updatedAt: last } });
      await tx.reservationDepositTransaction.updateMany({ where: { reservationId: order.reservationId, type: 'DEPOSIT' }, data: { confirmedAt: depositAt, createdAt: depositAt } });
      await tx.reservationDepositTransaction.updateMany({ where: { reservationId: order.reservationId, type: 'APPLY_TO_BILL' }, data: { confirmedAt: clock.paid, createdAt: clock.paid } });
      const deposits = await tx.reservationDepositTransaction.findMany({ where: { reservationId: order.reservationId, type: 'DEPOSIT' }, select: { id: true } });
      await tx.cashVoucher.updateMany({ where: { sourceType: 'RESERVATION_DEPOSIT', sourceTransactionId: { in: deposits.map(row => row.id) } }, data: { occurredAt: depositAt, createdAt: depositAt, updatedAt: depositAt } });
    }
  });
}
