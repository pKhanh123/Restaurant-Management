import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchOrderKitchenStockTrace, type OrderKitchenStockTraceDto } from '../../api/orderKitchenStockTrace';
import { OrderKitchenStockTrace } from './OrderKitchenStockTrace';
vi.mock('react-native', () => ({ Text: 'Text', View: 'View', Pressable: 'Pressable', StyleSheet: { create: (s: unknown) => s } }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
vi.mock('../../api/orderKitchenStockTrace', () => ({ fetchOrderKitchenStockTrace: vi.fn() }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const record: OrderKitchenStockTraceDto = {
  id: 15, code: 'DEMO-15', status: 'COMPLETED', createdAt: '2026-12-24T03:50:00Z', paidAt: '2026-12-24T03:55:00Z',
  preparingAt: null, readyAt: null, completedAt: '2026-12-24T04:00:00Z', cancelledAt: null, voidedAt: null, voidReason: null,
  itemCancellations: [{ id: 3, orderItemId: 4, menuItemName: 'Mì', quantity: 2, reason: 'Khách đổi món', cancelledAt: '2026-12-24T03:52:00Z',
    preparationStateSnapshot: 'NOT_STARTED', inventoryEffect: 'NONE', inventoryWaste: null }],
  movementCount: 1, movements: [{ id: 7, type: 'AUTO_DEDUCT', ingredientId: 10, ingredient: { name: 'Bột mì', unit: 'kg' },
    quantity: -0.24, createdAt: '2026-12-24T03:55:00Z', orderReturnId: null }],
};
async function show(token: string | null = 'staff') {
  let renderer!: ReactTestRenderer & { toJSON(): unknown; unmount(): void };
  await act(async () => { renderer = create(<OrderKitchenStockTrace token={token} orderId={15} />) as typeof renderer; });
  return renderer;
}
describe('order kitchen trace entry point', () => {
  beforeEach(() => vi.resetAllMocks());
  it('fetches only on open and shows real lines, cancellation reason and separation of posted vs unlinked waste', async () => {
    vi.mocked(fetchOrderKitchenStockTrace).mockResolvedValue(record);
    const view = await show(); expect(fetchOrderKitchenStockTrace).not.toHaveBeenCalled();
    await act(async () => { view.root.findByProps({ testID: 'kitchen-stock-toggle-15' }).props.onPress(); });
    expect(fetchOrderKitchenStockTrace).toHaveBeenCalledWith('staff', 15);
    const result = JSON.stringify(view.toJSON());
    for (const fragment of ['Khách đổi món', 'Xuất nguyên liệu cho đơn', 'Bột mì', 'Đã phục vụ', 'Thời điểm ghi nhận thanh toán', 'không được cộng vào đây']) expect(result).toContain(fragment);
    await act(async () => { view.unmount(); });
  });
  it('distinguishes confirmed finished stock from a legacy return without evidence', async () => {
    vi.mocked(fetchOrderKitchenStockTrace).mockResolvedValue({ ...record, finishedStock: {
      items: [{ id: 4, finishedStockHeldQuantity: 2, finishedStockHeldAt: record.createdAt, menuItem: { name: 'Mì' } }],
      returns: [{ id: 9, returnCode: 'THD001', completedAt: record.completedAt,
        lines: [{ id: 10, orderItemId: 4, menuItemName: 'Mì', finishedStockRestoredQuantity: null }] }],
    } });
    const view = await show();
    await act(async () => { view.root.findByProps({ testID: 'kitchen-stock-toggle-15' }).props.onPress(); });
    const result = JSON.stringify(view.toJSON());
    expect(result).toContain('đã giữ 2 phần');
    expect(result).toContain('THD001 · Mì: chưa xác minh tồn thành phẩm, cần đối soát');
    expect(result).not.toContain('đã nhập lại 0 phần thành phẩm');
    await act(async () => { view.unmount(); });
  });
  it('hides the entry when signed out and does not infer ingredients for staff-only summary', async () => {
    const hidden = await show(null); expect(hidden.toJSON()).toBeNull();
    vi.mocked(fetchOrderKitchenStockTrace).mockResolvedValue({ ...record, movements: null });
    const view = await show(); await act(async () => { view.root.findByProps({ testID: 'kitchen-stock-toggle-15' }).props.onPress(); });
    expect(JSON.stringify(view.toJSON())).toContain('1 dòng giao dịch'); expect(JSON.stringify(view.toJSON())).not.toContain('Bột mì');
    await act(async () => { hidden.unmount(); view.unmount(); });
  });
});
