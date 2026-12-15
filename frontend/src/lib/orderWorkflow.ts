import type { OrderStatus, PaymentStatus, Role } from '../api/contracts';

export const orderPaymentLabel = (paymentStatus: PaymentStatus): string => ({
  UNPAID: 'Chưa thanh toán', WAITING_CONFIRMATION: 'Chờ xác nhận thanh toán',
  PAID: 'Đã thanh toán', VOIDED: 'Đã hoàn tác thanh toán'
})[paymentStatus];

export function orderWorkflowLabel(status: OrderStatus, paymentStatus: PaymentStatus): string {
  const payment = orderPaymentLabel(paymentStatus);
  if (status === 'CANCELLED') return `Đã hủy · ${payment}`;
  if (status === 'COMPLETED') return `Đã phục vụ · ${payment}`;
  const stage = { PENDING: 'Chờ bếp', PREPARING: 'Đang chế biến', READY: 'Sẵn sàng giao' }[status];
  return `${payment} · ${stage}`;
}

export function canCollectOrderPayment(role: Role | undefined, status: OrderStatus, paymentStatus: PaymentStatus) {
  return (role === 'CASHIER' || role === 'ADMIN') && status !== 'CANCELLED' && paymentStatus === 'UNPAID';
}

export function isOrderClosed(status: OrderStatus, paymentStatus: PaymentStatus) {
  return status === 'CANCELLED' || (status === 'COMPLETED' && paymentStatus === 'PAID');
}
