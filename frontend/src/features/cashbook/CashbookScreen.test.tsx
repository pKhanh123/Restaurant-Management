import React from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { native, response } = vi.hoisted(() => ({
  native: (name: string) => { const Component = (props: any) => React.createElement(name, props, props.children); Component.displayName = name; return Component; },
  response: { current: null as any }
}));
vi.mock('react-native', () => ({ ActivityIndicator: native('ActivityIndicator'), Modal: native('Modal'), Pressable: native('Pressable'), ScrollView: native('ScrollView'), StyleSheet: { create: (value: any) => value, hairlineWidth: 1 }, Text: native('Text'), TextInput: native('TextInput'), View: native('View'), useWindowDimensions: () => ({ width: 1280, height: 900 }) }));
vi.mock('lucide-react-native', () => { const Icon = native('Icon'); return { Download: Icon, Plus: Icon, RefreshCw: Icon, Settings2: Icon, X: Icon }; });
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ token: 'token', user: { role: 'ADMIN' } }) }));
vi.mock('../../contexts/RestaurantContext', () => ({ useRestaurant: () => ({ cashbookRevision: 0 }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: { surfaceCanvas: '#f4f3f0', surfaceBase: '#fff', surfaceRaised: '#fff', surfaceSunken: '#eee', borderSubtle: '#ddd', textPrimary: '#222', textSecondary: '#555', primary: '#b42318', secondary: '#c66a15', success: '#15803d', danger: '#b42318', interactiveQuiet: '#f4f3f0', interactiveSecondary: '#eee' } }) }));
vi.mock('../../ui', () => ({ Button: ({ label, onPress, disabled, testID }: any) => React.createElement('Button', { label, onPress, disabled, testID }, label), EmptyState: ({ title, description }: any) => React.createElement('EmptyState', null, `${title} ${description}`), Field: ({ label, value, onChangeText }: any) => React.createElement('Field', { label, value, onChangeText }), InlineAlert: ({ message }: any) => React.createElement('InlineAlert', null, message), ScreenHeader: ({ title, actions }: any) => React.createElement('ScreenHeader', null, title, actions), Surface: ({ children }: any) => React.createElement('Surface', null, children) }));
vi.mock('../../api/cashbook', () => ({
  activateCashbookApi: vi.fn(), cancelCashVoucherApi: vi.fn(), createCashbookAccountApi: vi.fn(), createCashFlowCategoryApi: vi.fn(), createCashVoucherApi: vi.fn(), downloadCashbookExportApi: vi.fn(),
  fetchCashVoucherSourceApi: vi.fn(async () => ({orders:[],reservation:null,reason:null})),
  fetchCashbookApi: vi.fn(async () => response.current), fetchCashbookSettingsApi: vi.fn(async () => ({ activatedAt: '2026-10-01T00:00:00.000Z', activatedByUserId: 1, accounts: [], categories: [] }))
}));
import { CashbookScreen } from './CashbookScreen';
import { createCashVoucherApi, fetchCashbookApi, fetchCashbookSettingsApi } from '../../api/cashbook';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
describe('CashbookScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    response.current = {
      page: 1, pageSize: 25,
      balanceSummary: { openingBalance: 800000, closingBalance: 650000, accountCount: 1, from: null, to: null },
      filteredSummary: { rowCount: 2, totalReceipts: 100000, totalPayments: 250000, netMovement: -150000 },
      items: [{ id: 2, code: 'PT-002', direction: 'RECEIPT', status: 'POSTED', occurredAt: '2026-10-02T07:00:00.000Z', updatedAt: '2026-10-02T07:00:00.000Z', amount: 100000, accountId: 1, categoryId: 1, paymentMethod: 'CASH', note: null, counterpartyName: 'Khách', sourceType: 'ORDER_PAYMENT', sourceCode: 'HD-20261002-0001', sourceInvoiceNumber: 'INV-001', sourceInvoiceDate: '2026-10-01T00:00:00.000Z', account: { id: 1, code: 'CASH', name: 'Tiền mặt', type: 'CASH' }, category: { id: 1, code: 'DEPOSIT', name: 'Cọc', direction: 'RECEIPT', affectsBusinessResultDefault: false, isSystem: true, isActive: true }, reversalOf: { id: 1, code: 'PT-001', direction: 'PAYMENT', amount: 100000 }, reversal: null }]
    };
  });

  it('shows real balance separately from filtered totals and displays reversal linkage', async () => {
    let screen: any;
    await act(async () => { screen = create(<CashbookScreen />); await Promise.resolve(); });
    const serialized = JSON.stringify(screen.toJSON());
    expect(serialized).toContain('Số dư thực của quỹ');
    expect(serialized).toContain('Tổng thu theo bộ lọc');
    expect(serialized).toContain('Bút toán đảo của PT-001');
    expect(serialized).toContain('HD-20261002-0001');
    expect(serialized).toContain('INV-001');
    expect(serialized).toContain('Đã ghi sổ');
    await act(async () => screen.unmount());
  });

  it('prints source voucher and supplier invoice references for reconciliation', async () => {
    let screen: any;
    await act(async () => { screen = create(<CashbookScreen />); await Promise.resolve(); });
    const row = screen.root.findAllByType('Pressable').find((item: any) => item.findAllByType('Text').some((text: any) => text.children.includes('PT-002')));
    await act(async () => row.props.onPress());
    const serialized = JSON.stringify(screen.toJSON());
    expect(serialized).toContain('Chứng từ nguồn');
    expect(serialized).toContain('Số hóa đơn');
    await act(async () => screen.unmount());
  });

  it('reloads the ledger after an explicit refresh', async () => {
    let screen: any;
    await act(async () => { screen = create(<CashbookScreen />); await Promise.resolve(); });
    const button = screen.root.findAllByProps({ label: 'Tải lại' })[0];
    await act(async () => { button.props.onPress(); await Promise.resolve(); });
    expect(fetchCashbookApi).toHaveBeenCalledTimes(2);
    await act(async () => screen.unmount());
  });

  it('explains why a zero-amount voucher cannot be posted', async () => {
    let screen: any;
    await act(async () => { screen = create(<CashbookScreen />); await Promise.resolve(); });
    await act(async () => { screen.root.findByProps({ label: 'Lập phiếu' }).props.onPress(); });
    await act(async () => { screen.root.findByProps({ label: 'Số tiền (VND)' }).props.onChangeText('0'); });
    await act(async () => { screen.root.findByProps({ label: 'Ghi sổ' }).props.onPress(); });
    const serialized = JSON.stringify(screen.toJSON());
    expect(serialized).toContain('Số tiền phải là số nguyên');
    expect(serialized).toContain('Chưa có danh mục phiếu thu đang hoạt động');
    expect(createCashVoucherApi).not.toHaveBeenCalled();
    await act(async () => screen.unmount());
  });

  it('keeps a valid draft open and shows the server error inside the form', async () => {
    vi.mocked(fetchCashbookSettingsApi).mockResolvedValueOnce({
      activatedAt: '2026-10-01T00:00:00.000Z', activatedByUserId: 1,
      accounts: [{ id: 1, name: 'Tiền mặt', type: 'CASH', isDefault: true, isActive: true }],
      categories: [{ id: 2, name: 'Thu khác', direction: 'RECEIPT', isSystem: false, isActive: true }]
    } as any);
    vi.mocked(createCashVoucherApi).mockRejectedValueOnce(new Error('Máy chủ từ chối ghi sổ'));
    let screen: any;
    await act(async () => { screen = create(<CashbookScreen />); await Promise.resolve(); });
    await act(async () => { screen.root.findByProps({ label: 'Lập phiếu' }).props.onPress(); });
    await act(async () => { screen.root.findByProps({ label: 'Số tiền (VND)' }).props.onChangeText('1000'); });
    const category = screen.root.findAllByType('Pressable').find((item: any) => item.findAllByType('Text').some((text: any) => text.children.includes('Chọn danh mục')));
    await act(async () => category.props.onPress());
    const option = screen.root.findAllByType('Pressable').find((item: any) => item.findAllByType('Text').some((text: any) => text.children.includes('Thu khác')));
    await act(async () => option.props.onPress());
    await act(async () => { screen.root.findByProps({ label: 'Ghi sổ' }).props.onPress(); await Promise.resolve(); });
    expect(JSON.stringify(screen.toJSON())).toContain('Máy chủ từ chối ghi sổ');
    expect(screen.root.findByProps({ label: 'Số tiền (VND)' }).props.value).toBe('1000');
    await act(async () => screen.unmount());
  });

  it('retains written fields through a settings refresh and clears only invalid selections', async () => {
    const settings = {
      activatedAt: '2026-10-01T00:00:00.000Z', activatedByUserId: 1,
      accounts: [{ id: 1, name: 'Tiền mặt', type: 'CASH', isDefault: true, isActive: true }],
      categories: [{ id: 2, name: 'Thu khác', direction: 'RECEIPT', isSystem: false, isActive: true }]
    } as Awaited<ReturnType<typeof fetchCashbookSettingsApi>>;
    vi.mocked(fetchCashbookSettingsApi)
      .mockResolvedValueOnce(settings)
      .mockResolvedValueOnce(structuredClone(settings))
      .mockResolvedValueOnce({ ...settings, accounts: [], categories: [] });
    let screen: any;
    await act(async () => { screen = create(<CashbookScreen />); });
    await act(async () => { screen.root.findByProps({ label: 'Lập phiếu' }).props.onPress(); });
    await act(async () => {
      screen.root.findByProps({ label: 'Số tiền (VND)' }).props.onChangeText('250000');
      screen.root.findByProps({ label: 'Nội dung' }).props.onChangeText('Ca tối');
    });
    const option = (name: string) => screen.root.findAllByType('Pressable')
      .find((item: any) => item.findAllByType('Text').some((text: any) => text.children.includes(name)));
    await act(async () => option('Chọn danh mục').props.onPress());
    await act(async () => option('Thu khác').props.onPress());
    const refresh = () => screen.root.findAllByProps({ label: 'Tải lại' })[0].props.onPress();
    await act(async () => refresh());
    expect(screen.root.findByProps({ label: 'Số tiền (VND)' }).props.value).toBe('250000');
    expect(option('Thu khác')).toBeDefined();

    await act(async () => refresh());
    expect(screen.root.findByProps({ label: 'Số tiền (VND)' }).props.value).toBe('250000');
    expect(screen.root.findByProps({ label: 'Nội dung' }).props.value).toBe('Ca tối');
    expect(option('Chọn tài khoản phù hợp')).toBeDefined();
    expect(option('Chọn danh mục')).toBeDefined();
    await act(async () => screen.root.findByProps({ label: 'Ghi sổ' }).props.onPress());
    expect(createCashVoucherApi).not.toHaveBeenCalled();

    await act(async () => screen.root.findAllByProps({ label: 'Đóng' })[0].props.onPress());
    await act(async () => { screen.root.findByProps({ label: 'Lập phiếu' }).props.onPress(); });
    expect(screen.root.findByProps({ label: 'Số tiền (VND)' }).props.value).toBe('');
    await act(async () => screen.unmount());
  });
});
