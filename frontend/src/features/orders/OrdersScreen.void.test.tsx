import React from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, expect, it, vi } from 'vitest';
import type { OrderInvoiceDetailDto } from '../../api/contracts';

const { native, role, voidOrder, payOrder } = vi.hoisted(() => ({
  native: (name: string) => { const Component = (props: any) => React.createElement(name, props, props.children); Component.displayName = name; return Component; },
  role: { current: 'ADMIN' }, voidOrder: vi.fn(), payOrder: vi.fn()
}));
vi.mock('react-native', () => ({ ActivityIndicator: native('ActivityIndicator'), Modal: native('Modal'), Pressable: native('Pressable'), ScrollView: native('ScrollView'), Text: native('Text'), TextInput: native('TextInput'), View: native('View'), StyleSheet: { create: (value: any) => value }, Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 1280 }) }));
vi.mock('lucide-react-native', () => Object.fromEntries('Check ChevronLeft ChevronRight Download FileSpreadsheet Printer ReceiptText RefreshCw Search X'.split(' ').map(name => [name, native(name)])));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ token: 'test-token', user: { role: role.current } }) }));
vi.mock('../../contexts/RestaurantContext', () => ({ useRestaurant: () => ({ latestOrderStatusChanged: null, latestOrderPaymentChanged: null, payOrder, voidOrder }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
vi.mock('../../ui', () => ({ AppIcon: () => null, Button: ({ label, onPress, disabled, testID }: any) => React.createElement('Button', { label, onPress, disabled, testID }, label), EmptyState: () => null, InlineAlert: ({ message }: any) => React.createElement('InlineAlert', null, message), ScreenHeader: () => null, StatusBadge: ({ label }: any) => label, Surface: ({ children }: any) => children }));
vi.mock('../pos/PayLaterApproval', () => ({ PayLaterApproval: () => null }));
vi.mock('../cashbook/CashbookAccountChoice', () => ({ CashbookAccountChoice: () => null }));
vi.mock('./SalesReturnListScreen', () => ({ SalesReturnListScreen: () => null }));
vi.mock('./DeliveryPartnersScreen', () => ({ DeliveryPartnersScreen: () => null }));
vi.mock('../pos/receiptPdf', () => ({ createOrderInvoicePdfHtml: () => '' }));
vi.mock('../../api/cashbook', () => ({}));
vi.mock('../../lib/pdfExport', () => ({ exportHtmlAsPdf: vi.fn() }));

const invoice: OrderInvoiceDetailDto = { id: 9, code: 'CRISPY-20261223-8680', createdAt: '2026-12-23T08:00:00.000Z', orderType: 'TAKE_AWAY',
  status: 'PENDING', paymentStatus: 'UNPAID', paymentMethod: null, customerName: null, tableNumber: null,
  totalGoods: 77_000, discountAmount: 7_700, totalAfterDiscount: 69_300, vatAmount: 5_544, finalAmount: 74_844, paidAmount: 0,
  itemCount: 1, items: [], deliveryFee: 0, deliveryAddress: null, deliveryPartnerName: null, buzzerNumber: null,
  voucherCode: 'CRISPY10', voidReason: null, paidAt: null, notes: 'TEST - KHONG PHUC VU', createdByUser: null };
vi.mock('../../api/orderInvoices', () => ({
  fetchOrderInvoicesApi: vi.fn(async () => ({ items: [invoice], summary: { totalFinal: 74_844, totalPaid: 0 }, pagination: { page: 1, totalPages: 1, totalRows: 1 } })),
  fetchOrderInvoiceDetailApi: vi.fn(async () => invoice), downloadOrderInvoiceExportApi: vi.fn()
}));
vi.mock('../kds/OrderKitchenStockTrace', () => ({ OrderKitchenStockTrace: () => null }));
vi.mock('../cashbook/CashTracePanels', () => ({ InvoiceTracePanel: () => null }));
vi.mock('../pos/StaffDepositQuote', () => ({ StaffDepositQuote: () => null, useStaffDepositQuote: () => ({ required: false, quote: null, loading: false, error: '', refresh: vi.fn(), invalidate: vi.fn() }) }));

import { OrdersScreen } from './OrdersScreen';
import { fetchOrderInvoicesApi } from '../../api/orderInvoices';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => { vi.clearAllMocks(); role.current = 'ADMIN'; voidOrder.mockResolvedValue({ success: true, order: { ...invoice, status: 'CANCELLED', paymentStatus: 'VOIDED', voidReason: 'TEST - KHONG PHUC VU' } }); });

async function openInvoice(screen: any) {
  const row = screen.root.findAllByType('Pressable').find((item: any) => item.findAllByType('Text').some((text: any) => text.children.includes(invoice.code)));
  await act(async () => { row.props.onPress(); await Promise.resolve(); });
}

it('lets Admin void an unpaid takeaway with a reason and never collects payment', async () => {
  let screen: any;
  await act(async () => { screen = create(<OrdersScreen />); await Promise.resolve(); });
  await openInvoice(screen);
  await act(async () => screen.root.findByProps({ testID: 'invoice-open-void' }).props.onPress());
  await act(async () => screen.root.findByProps({ testID: 'invoice-confirm-void' }).props.onPress());
  expect(voidOrder).not.toHaveBeenCalled();
  expect(JSON.stringify(screen.toJSON())).toContain('Lý do hủy đơn phải có ít nhất 3 ký tự');
  await act(async () => screen.root.findByProps({ testID: 'invoice-void-reason' }).props.onChangeText('TEST - KHONG PHUC VU'));
  await act(async () => { screen.root.findByProps({ testID: 'invoice-confirm-void' }).props.onPress(); await Promise.resolve(); });
  expect(voidOrder).toHaveBeenCalledWith(9, 'TEST - KHONG PHUC VU');
  expect(payOrder).not.toHaveBeenCalled();
  await act(async () => screen.unmount());
});

it('does not show the void action to Cashier', async () => {
  role.current = 'CASHIER';
  let screen: any;
  await act(async () => { screen = create(<OrdersScreen />); await Promise.resolve(); });
  await openInvoice(screen);
  expect(screen.root.findAllByProps({ testID: 'invoice-open-void' })).toHaveLength(0);
  await act(async () => screen.unmount());
});

it('keeps the newer invoice search result and totals when the previous request resolves last', async () => {
  let screen: any;
  await act(async () => { screen = create(<OrdersScreen />); });
  type Result = Awaited<ReturnType<typeof fetchOrderInvoicesApi>>;
  let resolveOld!: (result: Result) => void;
  let resolveNew!: (result: Result) => void;
  vi.mocked(fetchOrderInvoicesApi)
    .mockReturnValueOnce(new Promise<Result>(resolve => { resolveOld = resolve; }))
    .mockReturnValueOnce(new Promise<Result>(resolve => { resolveNew = resolve; }));
  const search = () => screen.root.findByProps({ accessibilityLabel: 'Tìm theo mã hóa đơn' });
  await act(async () => search().props.onChangeText('A'));
  await act(async () => search().props.onChangeText('AB'));
  const response = (code: string, totalFinal: number): Result => ({
    items: [{ ...invoice, code, finalAmount: totalFinal }],
    summary: { totalFinal, totalGoods: invoice.totalGoods, totalDiscount: invoice.discountAmount,
      totalAfterDiscount: invoice.totalAfterDiscount, totalVat: invoice.vatAmount, totalPaid: 0 },
    pagination: { page: 1, pageSize: 50, totalPages: 1, totalRows: 1 }
  });
  await act(async () => resolveNew(response('AB-NEW', 200000)));
  await act(async () => resolveOld(response('A-OLD', 100000)));
  const rendered = JSON.stringify(screen.toJSON());
  expect(search().props.value).toBe('AB');
  expect(rendered).toContain('AB-NEW');
  expect(rendered).toContain('200.000');
  expect(rendered).not.toContain('A-OLD');
  await act(async () => screen.unmount());
});
