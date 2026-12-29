import { describe, expect, it } from 'vitest';
import { canVoidUnpaidInvoice, getInvoiceCustomerLabel, getOrderStatusPresentation, formatInvoiceMoney } from './invoiceViewModel';

describe('invoice view model', () => {
  it('formats Vietnamese money and missing customer without inventing data', () => {
    expect(formatInvoiceMoney(151200)).toBe('151.200 ₫');
    expect(getInvoiceCustomerLabel({ customerName: null })).toBe('—');
  });

  it('maps order lifecycle status to a stable Native badge', () => {
    expect(getOrderStatusPresentation('COMPLETED')).toEqual({ label: 'Hoàn thành', tone: 'success' });
    expect(getOrderStatusPresentation('CANCELLED')).toEqual({ label: 'Đã hủy', tone: 'danger' });
  });

  it('offers voiding only to Admin for unpaid active orders', () => {
    const order = { orderType: 'TAKE_AWAY' as const, status: 'PENDING' as const, paymentStatus: 'UNPAID' as const };
    expect(canVoidUnpaidInvoice('ADMIN', order)).toBe(true);
    expect(canVoidUnpaidInvoice('CASHIER', order)).toBe(false);
    expect(canVoidUnpaidInvoice('ADMIN', { ...order, paymentStatus: 'PAID' })).toBe(false);
    expect(canVoidUnpaidInvoice('ADMIN', { ...order, status: 'COMPLETED' })).toBe(false);
    expect(canVoidUnpaidInvoice('ADMIN', { ...order, orderType: 'DINE_IN' })).toBe(true);
    expect(canVoidUnpaidInvoice('ADMIN', { ...order, orderType: 'DELIVERY' })).toBe(true);
  });
});
