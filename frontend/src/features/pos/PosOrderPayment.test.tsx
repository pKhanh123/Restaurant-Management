import React from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderInvoiceDetailDto } from '../../api/contracts';

const state = vi.hoisted(() => ({
  pay: vi.fn(), read: vi.fn(), events: {} as Record<string, unknown>,
  deposit: { required: false, quote: null as any, invalidate: vi.fn(), refresh: vi.fn(), loading: false, error: '' }
}));
vi.mock('react-native', () => ({ Text: 'Text', View: 'View', Pressable: 'Pressable' }));
vi.mock('../../ui', () => ({ Button: 'Button', InlineAlert: 'InlineAlert' }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ token: 'fixture-only', user: { role: 'CASHIER' } }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
vi.mock('../../contexts/RestaurantContext', () => ({ useRestaurant: () => ({ payOrder: state.pay, ...state.events }) }));
vi.mock('../../api/orderInvoices', () => ({ fetchOrderInvoiceDetailApi: state.read }));
vi.mock('../cashbook/CashbookAccountChoice', () => ({ CashbookAccountChoice: 'CashbookAccountChoice' }));
vi.mock('./StaffDepositQuote', () => ({ useStaffDepositQuote: () => state.deposit, StaffDepositQuote: 'StaffDepositQuote' }));
import { PosOrderPayment } from './PosOrderPayment';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const order = { id: 41, code: 'FIXTURE-41', status: 'PENDING', paymentStatus: 'UNPAID', orderType: 'DINE_IN', finalAmount: 10800 } as OrderInvoiceDetailDto;

describe('payment inside the POS table diagram', () => {
  beforeEach(() => {
    vi.clearAllMocks(); state.events = {}; state.deposit.required = false; state.deposit.quote = null;
  });
  it('posts the displayed total once and closes only after the server confirms payment', async () => {
    let done: (value: any) => void = () => undefined;
    state.pay.mockImplementation(() => new Promise(resolve => { done = resolve; }));
    const onPaid = vi.fn(), onBusyChange = vi.fn(); let screen: any;
    await act(async () => { screen = create(<PosOrderPayment order={order} onPaid={onPaid} onCancel={vi.fn()} onBusyChange={onBusyChange} />); });
    const button = screen.root.findByProps({ testID: 'pos-confirm-saved-payment' });
    await act(async () => { button.props.onPress(); button.props.onPress(); });
    expect(state.pay).toHaveBeenCalledTimes(1);
    expect(state.pay).toHaveBeenCalledWith(41, 'CASH', null, undefined, 10800);
    expect(onPaid).not.toHaveBeenCalled();
    await act(async () => { done({ success: true, order: { ...order, paymentStatus: 'PAID' } }); });
    expect(onPaid).toHaveBeenCalledWith(expect.objectContaining({ paymentStatus: 'PAID' }));
    expect(onBusyChange.mock.calls).toEqual([[true], [false]]);
    await act(async () => screen.unmount());
  });
  it('requires a reload after a failed collection and refuses a second request meanwhile', async () => {
    state.pay.mockResolvedValue({ success: false, error: 'Cần mở ca thu ngân' });
    state.read.mockResolvedValue(order);
    let screen: any;
    await act(async () => { screen = create(<PosOrderPayment order={order} onPaid={vi.fn()} onCancel={vi.fn()} onBusyChange={vi.fn()} />); });
    await act(async () => screen.root.findByProps({ testID: 'pos-confirm-saved-payment' }).props.onPress());
    expect(screen.root.findByProps({ testID: 'pos-confirm-saved-payment' }).props.disabled).toBe(true);
    await act(async () => screen.root.findByProps({ testID: 'pos-confirm-saved-payment' }).props.onPress());
    expect(state.pay).toHaveBeenCalledTimes(1);
    await act(async () => screen.root.findByProps({ testID: 'pos-reload-saved-payment' }).props.onPress());
    expect(state.read).toHaveBeenCalledWith('fixture-only', 41);
    expect(screen.root.findByProps({ testID: 'pos-confirm-saved-payment' }).props.disabled).toBe(false);
    await act(async () => screen.unmount());
  });
  it('blocks a stale snapshot when another machine changes the same order', async () => {
    const props = { order, onPaid: vi.fn(), onCancel: vi.fn(), onBusyChange: vi.fn() }; let screen: any;
    await act(async () => { screen = create(<PosOrderPayment {...props} />); });
    state.events = { latestOrderPaymentChanged: { orderId: 41, paymentStatus: 'PAID' } };
    await act(async () => screen.update(<PosOrderPayment {...props} />));
    expect(screen.root.findByProps({ testID: 'pos-confirm-saved-payment' }).props.disabled).toBe(true);
    await act(async () => screen.root.findByProps({ testID: 'pos-confirm-saved-payment' }).props.onPress());
    expect(state.pay).not.toHaveBeenCalled();
    await act(async () => screen.unmount());
  });
  it('waits for the deposit quote and forwards the exact credited quote', async () => {
    state.deposit.required = true;
    const props = { order: { ...order, reservationId: 7, createdByUser: { id: 4, name: 'Staff fixture' } }, onPaid: vi.fn(), onCancel: vi.fn(), onBusyChange: vi.fn() }; let screen: any;
    await act(async () => { screen = create(<PosOrderPayment {...props} />); });
    expect(screen.root.findByProps({ testID: 'pos-confirm-saved-payment' }).props.disabled).toBe(true);
    state.deposit.quote = { orderId: 41, reservationId: 7, totalAmount: 10800, availableDeposit: 10800, appliedDeposit: 10800, amountDue: 0 };
    state.pay.mockResolvedValue({ success: true, order: { ...order, paymentStatus: 'PAID' } });
    await act(async () => screen.update(<PosOrderPayment {...props} />));
    await act(async () => screen.root.findByProps({ testID: 'pos-confirm-saved-payment' }).props.onPress());
    expect(state.pay).toHaveBeenCalledWith(41, undefined, undefined, state.deposit.quote, 10800);
    await act(async () => screen.unmount());
  });
});
