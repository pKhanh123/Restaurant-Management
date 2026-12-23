import { describe, expect, it } from 'vitest';
import { activeTableOrders, isKitchenReady, kitchenVisibleOrders } from './order-workflow';

describe('prepayment before kitchen dispatch', () => {
  const pending = { status: 'PENDING', paymentStatus: 'UNPAID', payLaterAuthorized: false } as const;
  it.each(['DINE_IN', 'TAKE_AWAY'] as const)('blocks unpaid %s by default and admits approved or paid orders', orderType => {
    expect(isKitchenReady({ ...pending, orderType })).toBe(false);
    expect(isKitchenReady({ ...pending, orderType, paymentStatus: 'PAID' })).toBe(true);
    expect(isKitchenReady({ ...pending, orderType, payLaterAuthorized: true })).toBe(true);
  });
  it('preserves started orders and delivery while excluding unconfirmed payments', () => {
    expect(isKitchenReady({ ...pending, orderType: 'DINE_IN', status: 'PREPARING' })).toBe(true);
    expect(isKitchenReady({ ...pending, orderType: 'DELIVERY' })).toBe(true);
    expect(isKitchenReady({ ...pending, orderType: 'DINE_IN', payLaterAuthorized: true, paymentStatus: 'WAITING_CONFIRMATION' })).toBe(false);
    expect(isKitchenReady({ ...pending, orderType: 'DINE_IN', status: 'CANCELLED', paymentStatus: 'PAID' })).toBe(false);
    expect(activeTableOrders).not.toEqual(kitchenVisibleOrders);
  });
});
