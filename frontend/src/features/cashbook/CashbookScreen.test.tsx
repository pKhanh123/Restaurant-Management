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
import { activateCashbookApi, cancelCashVoucherApi, createCashVoucherApi, createCashbookAccountApi, fetchCashbookApi, fetchCashbookSettingsApi } from '../../api/cashbook';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
describe('CashbookScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchCashbookApi).mockReset().mockImplementation(async()=>response.current);
    vi.mocked(fetchCashbookSettingsApi).mockReset().mockResolvedValue({activatedAt:'2026-10-01T00:00:00Z',accounts:[],categories:[]} as any);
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
      accounts: [{ id: 1, code:'CASH', name: 'Tiền mặt', type: 'CASH', isDefault: true, isActive: true }],
      categories: [{ id: 2, code:'OTHER', name: 'Thu khác', direction: 'RECEIPT', isSystem: false, isActive: true }]
    } as any);
    vi.mocked(createCashVoucherApi).mockRejectedValueOnce(new Error('Máy chủ từ chối ghi sổ'));
    let screen: any;
    await act(async () => { screen = create(<CashbookScreen />); await Promise.resolve(); });
    await act(async () => { screen.root.findByProps({ label: 'Lập phiếu' }).props.onPress(); });
    await act(async () => { screen.root.findByProps({ label: 'Số tiền (VND)' }).props.onChangeText('1000'); });
    const category = screen.root.findAllByType('Pressable').find((item: any) => item.findAllByType('Text').some((text: any) => text.children.includes('Chọn danh mục')));
    await act(async () => category.props.onPress());
    const option = screen.root.findAllByType('Pressable').find((item: any) => item.findAllByType('Text').some((text: any) => text.children.includes('Thu khác · OTHER')));
    await act(async () => option.props.onPress());
    await act(async () => { screen.root.findByProps({ label: 'Ghi sổ' }).props.onPress(); await Promise.resolve(); });
    expect(JSON.stringify(screen.toJSON())).toContain('Máy chủ từ chối ghi sổ');
    expect(screen.root.findByProps({ label: 'Số tiền (VND)' }).props.value).toBe('1000');
    await act(async () => screen.unmount());
  });

  it('preserves an open voucher draft when a ledger refresh returns new settings objects', async () => {
    vi.mocked(fetchCashbookSettingsApi).mockImplementation(async()=>({activatedAt:'2026-10-01T00:00:00Z',accounts:[{id:1,name:'Cash',type:'CASH',isDefault:true,isActive:true}],categories:[]} as any));
    let screen:any;await act(async()=>{screen=create(<CashbookScreen/>);});
    await act(async()=>screen.root.findByProps({label:'Lập phiếu'}).props.onPress());
    await act(async()=>screen.root.findByProps({label:'Số tiền (VND)'}).props.onChangeText('125000'));
    await act(async()=>screen.root.findByProps({label:'Tải lại'}).props.onPress());
    expect(screen.root.findByProps({label:'Số tiền (VND)'}).props.value).toBe('125000');
    await act(async()=>screen.unmount());
  });

  it('keeps the latest filter response when an earlier search finishes last', async()=>{
    let completeOld!:(value:any)=>void;
    vi.mocked(fetchCashbookApi).mockResolvedValueOnce(response.current)
      .mockImplementationOnce(()=>new Promise(resolve=>{completeOld=resolve;}))
      .mockResolvedValueOnce({...response.current,items:[{...response.current.items[0],code:'LATEST-FILTER'}]});
    let screen:any;await act(async()=>{screen=create(<CashbookScreen/>);});
    const search=()=>screen.root.findByProps({label:'Tìm phiếu / đối tượng / nội dung'});
    await act(async()=>search().props.onChangeText('old'));
    await act(async()=>search().props.onChangeText('new'));
    await act(async()=>completeOld({...response.current,items:[{...response.current.items[0],code:'STALE-FILTER'}]}));
    expect(JSON.stringify(screen.toJSON())).toContain('LATEST-FILTER');expect(JSON.stringify(screen.toJSON())).not.toContain('STALE-FILTER');
    await act(async()=>screen.unmount());
  });

  it('shows a configuration failure inside the visible settings modal',async()=>{
    vi.mocked(createCashbookAccountApi).mockRejectedValueOnce(new Error('Fixture duplicate account'));
    let screen:any;await act(async()=>{screen=create(<CashbookScreen/>);});
    await act(async()=>screen.root.findByProps({label:'Cấu hình'}).props.onPress());
    await act(async()=>screen.root.findByProps({label:'Tạo tài khoản'}).props.onPress());
    const modal=screen.root.findAllByType('Modal').find((node:any)=>node.props.visible);
    expect(modal.findAllByType('InlineAlert').some((node:any)=>node.children.includes('Fixture duplicate account'))).toBe(true);
    await act(async()=>screen.unmount());
  });

  it('selects the correct account/category even when display names are duplicated',async()=>{
    vi.mocked(fetchCashbookSettingsApi).mockResolvedValue({activatedAt:'2026-10-01T00:00:00Z',
      accounts:[{id:1,code:'CASH-A',name:'QA cash',type:'CASH',isDefault:true,isActive:true},{id:2,code:'CASH-B',name:'QA cash',type:'CASH',isDefault:false,isActive:true}],
      categories:[{id:2,code:'OTHER-A',name:'QA other',direction:'RECEIPT',isSystem:false,isActive:true},{id:3,code:'OTHER-B',name:'QA other',direction:'RECEIPT',isSystem:false,isActive:true}]} as any);
    vi.mocked(createCashVoucherApi).mockResolvedValueOnce({} as any);
    let screen:any;await act(async()=>{screen=create(<CashbookScreen/>);});
    const pick=async(text:string)=>act(async()=>screen.root.findAllByType('Pressable').find((node:any)=>node.findAllByType('Text').some((child:any)=>child.children.includes(text))).props.onPress());
    await act(async()=>screen.root.findByProps({label:'Lập phiếu'}).props.onPress());
    await act(async()=>screen.root.findByProps({label:'Số tiền (VND)'}).props.onChangeText('1000'));
    await pick('QA cash · CASH-A');await pick('QA cash · CASH-B');await pick('Chọn danh mục');await pick('QA other · OTHER-B');
    await act(async()=>screen.root.findByProps({label:'Ghi sổ'}).props.onPress());
    expect(createCashVoucherApi).toHaveBeenCalledWith('token',expect.objectContaining({accountId:2,categoryId:3,amount:1000}),expect.any(String));
    await act(async()=>screen.unmount());
  });

  it('does not turn a blank opening balance into a confirmed zero',async()=>{
    vi.mocked(fetchCashbookSettingsApi).mockResolvedValueOnce({activatedAt:null,accounts:[{id:1,code:'CASH',name:'QA cash',type:'CASH',isActive:true}],categories:[]} as any);
    let screen:any;await act(async()=>{screen=create(<CashbookScreen/>);});
    await act(async()=>screen.root.findByProps({label:'Cấu hình'}).props.onPress());
    await act(async()=>screen.root.findByProps({label:'Kích hoạt Sổ quỹ'}).props.onPress());
    expect(activateCashbookApi).not.toHaveBeenCalled();expect(JSON.stringify(screen.toJSON())).toContain('ghi rõ 0');
    await act(async()=>screen.unmount());
  });

  it('shows manual reversal errors in the voucher dialog without using a browser prompt',async()=>{
    response.current.items=[{...response.current.items[0],sourceType:'MANUAL',reversalOf:null,reversal:null}];
    vi.mocked(cancelCashVoucherApi).mockRejectedValueOnce(new Error('QA stale voucher'));
    let screen:any;await act(async()=>{screen=create(<CashbookScreen/>);});
    await act(async()=>screen.root.findByProps({testID:'cashbook-voucher-2'}).props.onPress());
    await act(async()=>screen.root.findByProps({label:'Hủy và tạo bút toán đảo'}).props.onPress());
    await act(async()=>screen.root.findByProps({label:'Lý do hủy phiếu'}).props.onChangeText('QA correction'));
    await act(async()=>screen.root.findByProps({label:'Xác nhận hủy phiếu'}).props.onPress());
    const modal=screen.root.findAllByType('Modal').find((node:any)=>node.props.visible);
    expect(modal.findAllByType('InlineAlert').some((node:any)=>node.children.includes('QA stale voucher'))).toBe(true);
    await act(async()=>screen.unmount());
  });
});
