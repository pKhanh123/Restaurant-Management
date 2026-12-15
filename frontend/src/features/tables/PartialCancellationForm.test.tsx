import React from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ View: 'View', Text: 'Text' }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: { textPrimary: '#111' } }) }));
vi.mock('../../api/config', () => ({ getApiBaseUrl: () => 'https://api.example.test' }));
vi.mock('../../ui', () => ({ Button: 'Button', Field: 'Field', InlineAlert: 'InlineAlert' }));
vi.mock('../../api/partialOrderCancellation', async original => ({
  ...await original<typeof import('../../api/partialOrderCancellation')>(),
  cancelOrderItemPartially: vi.fn(),
  cancellationRequestId: () => 'cc9f3df6-9bad-4373-9bd4-d6e821a86098'
}));
import { cancelOrderItemPartially, PartialCancellationError } from '../../api/partialOrderCancellation';
import type { OrderDto, OrderItemDto } from '../../api/contracts';
import { PartialCancellationForm } from './PartialCancellationForm';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const item: OrderItemDto = { id: 8, orderId: 2, menuItemId: 3, menuItemName: 'Món mẫu', quantity: 3, unitPrice: 100, subtotal: 300 };

async function mount() {
  const onCancelled = vi.fn();
  const onConflict = vi.fn();
  let screen!: ReturnType<typeof create> & { unmount(): void };
  await act(async () => { screen = create(<PartialCancellationForm token="test-token" orderId={2} item={item}
    onCancelled={onCancelled} onConflict={onConflict} onClose={vi.fn()} />) as typeof screen; });
  const byId = (testID: string) => screen.root.findByProps({ testID });
  return { screen, byId, onCancelled, onConflict };
}

describe('partial cancellation form', () => {
  it('requires a reason and cannot remove an entire item line', async () => {
    const { screen, byId } = await mount();
    expect(byId('partial-cancel-confirm').props.disabled).toBe(true);
    await act(async () => {
      byId('partial-cancel-quantity').props.onChangeText('3');
      byId('partial-cancel-reason').props.onChangeText('Đổi món');
    });
    expect(byId('partial-cancel-confirm').props.disabled).toBe(true);
    await act(async () => screen.unmount());
  });

  it('retries the identical identifier after uncertain transport and only reports successful update', async () => {
    const updated = { id: 2, items: [{ ...item, quantity: 2 }] } as OrderDto;
    const api = vi.mocked(cancelOrderItemPartially);
    api.mockClear().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(updated);
    const { screen, byId, onCancelled } = await mount();
    await act(async () => { byId('partial-cancel-reason').props.onChangeText('Đổi món'); });
    await act(async () => { byId('partial-cancel-confirm').props.onPress(); });
    expect(onCancelled).not.toHaveBeenCalled();
    expect(byId('partial-cancel-quantity').props.editable).toBe(false);
    await act(async () => { byId('partial-cancel-confirm').props.onPress(); });
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls[0]).toEqual(api.mock.calls[1]);
    expect(onCancelled).toHaveBeenCalledWith(updated);
    await act(async () => screen.unmount());
  });

  it('refreshes on a definite conflict without emitting success', async () => {
    vi.mocked(cancelOrderItemPartially).mockRejectedValueOnce(new PartialCancellationError('Bếp đã bắt đầu', 409));
    const { screen, byId, onCancelled, onConflict } = await mount();
    await act(async () => { byId('partial-cancel-reason').props.onChangeText('Đổi món'); });
    await act(async () => { byId('partial-cancel-confirm').props.onPress(); });
    expect(onCancelled).not.toHaveBeenCalled();
    expect(onConflict).toHaveBeenCalledOnce();
    expect(byId('partial-cancel-error')).toBeDefined();
    await act(async () => screen.unmount());
  });
});
