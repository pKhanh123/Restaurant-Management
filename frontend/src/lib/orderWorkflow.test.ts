import { describe, expect, it } from 'vitest';
import { canApprovePayLater, canCollectOrderPayment, isOrderClosed, orderWorkflowLabel } from './orderWorkflow';

describe('independent order workflow axes', () => {
  it('keeps prepaid pending orders open for the kitchen', () => {
    expect(orderWorkflowLabel('PENDING', 'PAID')).toBe('Đã thanh toán · Chờ bếp');
    expect(isOrderClosed('PENDING', 'PAID')).toBe(false);
    expect(canCollectOrderPayment('CASHIER', 'PENDING', 'PAID')).toBe(false);
  });
  it('keeps served unpaid orders collectible until payment', () => {
    expect(orderWorkflowLabel('COMPLETED', 'UNPAID')).toBe('Đã phục vụ · Chưa thanh toán');
    expect(canCollectOrderPayment('CASHIER', 'COMPLETED', 'UNPAID')).toBe(true);
    expect(isOrderClosed('COMPLETED', 'UNPAID')).toBe(false);
    expect(isOrderClosed('COMPLETED', 'PAID')).toBe(true);
  });
  it('does not offer collection to kitchen or when not ordinarily unpaid', () => {
    expect(canCollectOrderPayment('KITCHEN', 'READY', 'UNPAID')).toBe(false);
    expect(canCollectOrderPayment('ADMIN', 'READY', 'WAITING_CONFIRMATION')).toBe(false);
    expect(canCollectOrderPayment('ADMIN', 'CANCELLED', 'UNPAID')).toBe(false);
  });
});

it('keeps unpaid orders off kitchen labels unless a manager granted an exception', () => {
  const order = { status: 'PENDING', paymentStatus: 'UNPAID', orderType: 'TAKE_AWAY' } as const;
  expect(orderWorkflowLabel('PENDING', 'UNPAID')).toBe('Chưa thanh toán · Chưa gửi bếp');
  expect(orderWorkflowLabel('PENDING', 'UNPAID', true)).toBe('Chưa thanh toán · Đã duyệt trả sau');
  expect(canApprovePayLater('ADMIN', order)).toBe(true);
  expect(canApprovePayLater('CASHIER', order)).toBe(false);
  expect(canApprovePayLater('ADMIN', { ...order, paymentStatus: 'WAITING_CONFIRMATION' })).toBe(false);
  expect(canApprovePayLater('ADMIN', { ...order, payLaterAuthorized: true })).toBe(false);
  expect(canApprovePayLater('ADMIN', { ...order, orderType: 'DELIVERY' })).toBe(false);
});
