import React from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import type { DiningTableDto, OrderDto } from '../../api/contracts';

vi.mock('react-native', () => ({ Text: 'Text', View: 'View' }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
vi.mock('../../ui', () => ({ Button: 'Button' }));
import { canAddToVisit, TableVisitSummary } from './TableVisitSummary';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const root = { id: 1, code: 'ROOT', tableId: 1, tableSessionId: 'visit', orderType: 'DINE_IN', status: 'COMPLETED', paymentStatus: 'PAID' } as OrderDto;
const child = { ...root, id: 2, code: 'ADDON', parentOrderId: 1, status: 'PENDING', paymentStatus: 'UNPAID', payLaterAuthorized: true } as OrderDto;
const table = { id: 1, status: 'OCCUPIED', currentSessionId: 'visit', visitOrders: [root, child], visitSummary: {
  settledAmount: 10800, outstandingAmount: 21600, refundedAmount: 0, pendingConfirmationAmount: 0
} } as DiningTableDto;

describe('current table visit', () => {
  it('allows add-ons after payment or kitchen admission, including a served receipt', () => {
    expect(canAddToVisit(table, root)).toBe(true);
    expect(canAddToVisit(table, child)).toBe(true);
    expect(canAddToVisit(table, { ...child, payLaterAuthorized: false })).toBe(false);
    expect(canAddToVisit(table, { ...child, payLaterAuthorized: false, status: 'PREPARING' })).toBe(true);
  });
  it('rejects a released table, old visit, cancellation and pending payment confirmation', () => {
    expect(canAddToVisit({ ...table, status: 'DIRTY' }, root)).toBe(false);
    expect(canAddToVisit({ ...table, currentSessionId: 'next' }, root)).toBe(false);
    expect(canAddToVisit(table, { ...root, status: 'CANCELLED' })).toBe(false);
    expect(canAddToVisit(table, { ...child, paymentStatus: 'WAITING_CONFIRMATION' })).toBe(false);
  });
  it('renders server totals and preserves explicit selection of each linked invoice', async () => {
    const onAddon = vi.fn(), onSelect = vi.fn(); let screen: any;
    await act(async () => { screen = create(<TableVisitSummary table={table} onAddon={onAddon} onSelect={onSelect} />); });
    expect(screen.root.findByProps({ testID: 'table-visit-outstanding' }).props.children.join('')).toContain('21.600');
    await act(async () => screen.root.findByProps({ testID: 'table-add-more' }).props.onPress());
    expect(onAddon).toHaveBeenCalledWith(child);
    await act(async () => screen.root.findByProps({ label: 'ROOT · Đã thanh toán' }).props.onPress());
    expect(onSelect).toHaveBeenCalledWith(root);
    await act(async () => screen.unmount());
  });
  it('does not offer add-ons for previous guests even if cached paid orders remain', async () => {
    let screen: any;
    await act(async () => { screen = create(<TableVisitSummary table={{ ...table, currentSessionId: 'next' }} onAddon={vi.fn()} />); });
    expect(screen.root.findAllByProps({ testID: 'table-add-more' })).toHaveLength(0);
    await act(async () => screen.unmount());
  });
  it('separates unapplied deposit estimates from verified payment totals', async () => {
    let screen: any;
    await act(async () => { screen = create(<TableVisitSummary table={{ ...table, visitSummary: {
      ...table.visitSummary!, availableDepositCredit: 4200, collectionEstimate: 17400
    } }} onAddon={vi.fn()} />); });
    const labels = screen.root.findAllByType('Text').map((node: any) => node.props.children.flat?.().join('') ?? node.props.children).join('\n');
    expect(labels).toContain('10.800');
    expect(labels).toContain('Cọc có thể áp (chưa ghi thanh toán): 4.200');
    expect(labels).toContain('Cần thu thêm dự kiến: 17.400');
    expect(screen.root.findByProps({ testID: 'table-visit-outstanding' }).props.children.join('')).toContain('21.600');
    await act(async () => screen.unmount());
  });
});
