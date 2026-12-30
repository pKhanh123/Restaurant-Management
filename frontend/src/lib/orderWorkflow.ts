import type { OrderDto, OrderStatus, PaymentStatus, Role } from '../api/contracts';

export const orderPaymentLabel = (paymentStatus: PaymentStatus): string => ({
  UNPAID: 'Chưa thanh toán', WAITING_CONFIRMATION: 'Chờ xác nhận thanh toán',
  PAID: 'Đã thanh toán', VOIDED: 'Đã hoàn tác thanh toán'
})[paymentStatus];

export function orderWorkflowLabel(status: OrderStatus, paymentStatus: PaymentStatus, payLaterAuthorized = false, requiresPrepay = true): string {
  const payment = orderPaymentLabel(paymentStatus);
  if (status === 'CANCELLED') return `Đã hủy · ${payment}`;
  if (status === 'COMPLETED') return `Đã phục vụ · ${payment}`;
  if (status === 'PENDING' && paymentStatus === 'UNPAID' && requiresPrepay) {
    return payLaterAuthorized ? 'Chưa thanh toán · Đã duyệt trả sau' : 'Chưa thanh toán · Chưa gửi bếp';
  }
  if (status === 'PENDING' && paymentStatus === 'WAITING_CONFIRMATION' && requiresPrepay) return payment + ' · Chưa gửi bếp';
  const stage = { PENDING: 'Chờ bếp', PREPARING: 'Đang chế biến', READY: 'Sẵn sàng giao' }[status];
  return `${payment} · ${stage}`;
}

export function canCollectOrderPayment(role: Role | undefined, status: OrderStatus, paymentStatus: PaymentStatus) {
  return (role === 'CASHIER' || role === 'ADMIN') && status !== 'CANCELLED' && paymentStatus === 'UNPAID';
}

export function canCollectSavedOrder(role: Role | undefined, order: Pick<OrderDto, 'status' | 'paymentStatus' | 'reservationId' | 'createdByUserId' | 'payLaterAuthorized'> & { createdByUser?: { id: number } | null }) {
  return canCollectOrderPayment(role, order.status, order.paymentStatus) &&
    (!order.reservationId || order.createdByUserId != null || order.createdByUser != null || order.payLaterAuthorized === true);
}

export function awaitsKitchenPayment(order: Pick<OrderDto, 'status' | 'paymentStatus' | 'orderType' | 'payLaterAuthorized'>) {
  return order.orderType !== 'DELIVERY' && order.status === 'PENDING' && order.paymentStatus === 'UNPAID' && !order.payLaterAuthorized;
}

export function isOrderClosed(status: OrderStatus, paymentStatus: PaymentStatus) {
  return status === 'CANCELLED' || (status === 'COMPLETED' && paymentStatus === 'PAID');
}

export function canApprovePayLater(role: Role | undefined, order: Pick<OrderDto, 'status' | 'paymentStatus' | 'orderType' | 'payLaterAuthorized'>) {
  return role === 'ADMIN' && order.orderType !== 'DELIVERY' && order.status === 'PENDING' &&
    order.paymentStatus === 'UNPAID' && !order.payLaterAuthorized;
}
