import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import type { OrderDto } from '../../api/contracts';
import { KdsBoard, type KdsStatus } from './KdsBoard';

vi.mock('react-native', () => ({
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value }
}));
vi.mock('lucide-react-native', () => ({ ChefHat: () => null, Clock3: () => null, Utensils: () => null }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
vi.mock('../../ui', () => ({
  Surface: ({ children }: { children: React.ReactNode }) => React.createElement('View', null, children),
  Button: (props: { testID: string; label: string; loading: boolean; onPress: () => void }) =>
    React.createElement('Pressable', props, props.label)
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fixture(status: KdsStatus, id: number, paymentStatus: OrderDto['paymentStatus']): OrderDto {
  return {
    id, code: `TEST-KDS-${id}`, receivedByEmployeeId: null, orderType: 'DINE_IN', tableNumber: id + 10,
    status, paymentStatus, totalAmount: 100, vatAmount: 0, finalAmount: 100,
    createdAt: '2026-12-15T04:00:00Z', updatedAt: '2026-12-15T04:00:00Z', notes: 'Ưu tiên cho trẻ',
    items: [{ id, orderId: id, menuItemId: 1, menuItemName: 'Gà sốt tỏi', quantity: 2, unitPrice: 50, subtotal: 100, notes: 'Ít cay' }]
  };
}

const waiting = fixture('PENDING', 1, 'PAID');
const preparing = fixture('PREPARING', 2, 'UNPAID');
const ready = fixture('READY', 3, 'UNPAID');
const ordersByStatus = { PENDING: [waiting], PREPARING: [preparing], READY: [ready] };
const now = Date.parse('2026-12-15T04:04:15Z');

async function board(wide: boolean, updatingOrderId: number | null = null) {
  const handleTransition = vi.fn();
  let renderer!: ReactTestRenderer & { unmount(): void };
  await act(async () => { renderer = create(<KdsBoard ordersByStatus={ordersByStatus} now={now}
    wide={wide} updatingOrderId={updatingOrderId} onTransition={handleTransition} />) as typeof renderer; });
  return { renderer, handleTransition };
}

describe('KDS operational board', () => {
  it('shows all three lanes, with independent payment labels and actionable next steps', async () => {
    const { renderer, handleTransition } = await board(true);
    const wide = renderer.root.findByProps({ testID: 'kds-board-wide' });
    expect(wide.findByProps({ testID: 'kds-lane-pending' })).toBeDefined();
    expect(wide.findByProps({ testID: 'kds-lane-preparing' })).toBeDefined();
    expect(wide.findByProps({ testID: 'kds-lane-ready' })).toBeDefined();
    const first = wide.findByProps({ testID: 'kds-card-TEST-KDS-1' });
    expect(first.findByProps({ testID: 'kds-order-payment-status' }).props.children).toBe('Đã thanh toán');
    expect(wide.findByProps({ testID: 'kds-card-TEST-KDS-3' })
      .findByProps({ testID: 'kds-order-payment-status' }).props.children).toBe('Chưa thanh toán');
    const text = first.findAllByType('Text').map(node => [node.props.children].flat().join(''));
    for (const value of ['Bàn 11', '04:15', 'Cần chú ý', 'Gà sốt tỏi', 'Ghi chú món: Ít cay', 'Ưu tiên cho trẻ']) {
      expect(text).toContain(value);
    }
    expect(text).toContain('2×');
    const action = first.findByProps({ testID: 'kds-action-btn-TEST-KDS-1' });
    expect(action.props.label).toBe('Bắt đầu chế biến');
    await act(async () => action.props.onPress());
    expect(handleTransition).toHaveBeenCalledWith(waiting);
    await act(async () => renderer.unmount());
  });

  it('keeps all status counts and exposes selected, busy and next step in compact mode', async () => {
    const { renderer } = await board(false, 2);
    const compact = renderer.root.findByProps({ testID: 'kds-board-compact' });
    const pending = compact.findByProps({ testID: 'kds-filter-pending' });
    const cooking = compact.findByProps({ testID: 'kds-filter-preparing' });
    expect(pending.props.accessibilityState.selected).toBe(true);
    expect(compact.findByProps({ testID: 'kds-filter-ready' }).props.accessibilityLabel).toMatch(/1 vé/);
    expect(compact.findAllByType('View').filter(node => node.props.testID === 'kds-card-TEST-KDS-2')).toHaveLength(0);
    await act(async () => cooking.props.onPress());
    expect(cooking.props.accessibilityState.selected).toBe(true);
    expect(compact.findAllByType('View').filter(node => node.props.testID === 'kds-card-TEST-KDS-1')).toHaveLength(0);
    expect(compact.findByProps({ testID: 'kds-action-btn-TEST-KDS-2' }).props).toMatchObject({
      label: 'Chuyển sang sẵn sàng', loading: true
    });
    await act(async () => renderer.unmount());
  });
});
