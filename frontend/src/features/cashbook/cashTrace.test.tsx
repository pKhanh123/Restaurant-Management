import React from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CashDrawerShift, InvoiceReconciliation } from '../../api/cashTrace';
const { api } = vi.hoisted(() => ({api:{fetchCashVoucherSourceApi:vi.fn(),fetchCashReconciliationApi:vi.fn(),fetchCashShiftsApi:vi.fn(),fetchCashShiftDetailApi:vi.fn(),openCashShiftApi:vi.fn(),closeCashShiftApi:vi.fn()}}));
vi.mock('../../api/cashbook', () => api);
vi.mock('react-native', () => ({Text:'Text',View:'View'}));
vi.mock('lucide-react-native', () => ({ Calendar: 'Calendar' }));
vi.mock('../reports/DatePickerModal', () => ({
  DatePickerModal: ({ visible, ...props }: any) => visible ? React.createElement('date-picker', props) : null
}));
vi.mock('../../contexts/ThemeContext', () => ({useTheme:() => ({theme:{}})}));
vi.mock('../../ui', () => ({
  Button:({label,onPress,disabled,testID}:any) => React.createElement('btn',{label,onPress,disabled,testID},label),
  Field:({label,onChangeText,value}:any) => React.createElement('field',{label,onChangeText,value}),
  InlineAlert:({message}:any) => React.createElement('alert',null,message),
  Surface:({children}:any) => React.createElement('section',null,children)
}));
import { InvoiceTracePanel, VoucherSourcePanel, DailyReconciliationPanel } from './CashTracePanels';
import { CashDrawerPanel } from './CashDrawerPanel';
import { isCashDate, parseVnd, vietnamDate } from './CashTraceParts';
import { CashDocumentLinks } from '../../navigation/CashDocumentLinks';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const stamp = '2026-12-23T18:00:00.000Z';
const actor = {id:8,name:'Thu ngân A'};
const shift: CashDrawerShift = {id:41,accountId:2,openedBy:actor,openedAt:stamp,openingFloat:50000,status:'OPEN',
  closedAt:null,closedBy:null,cashReceipts:300000,cashPayments:0,expectedCash:350000,countedCash:null,variance:null,varianceReason:null};
const mkPage = (items:any[],pageSize=20) => ({page:1,pageSize,total:items.length,items});
const settings = {activatedAt:stamp,accounts:[{id:2,name:'Két chính',type:'CASH',isActive:true,isDefault:true},{id:6,name:'Ngân hàng',type:'BANK',isActive:true},{id:9,name:'Ví',type:'E_WALLET',isActive:true}]} as any;
const reconciliation: InvoiceReconciliation = {
  totals:{invoiceAmount:500000,directReceived:300000,depositApplied:200000,refundDue:0,refunded:0,netReceived:500000,outstanding:0},
  entries:[
    {kind:'PAYMENT',amount:300000,paymentMethod:'CASH',id:80,voucher:{id:11,code:'PT-A'},occurredAt:stamp,reservationCode:null,status:'COMPLETED'},
    {kind:'DEPOSIT_RECEIVED',amount:200000,paymentMethod:'BANK_TRANSFER',id:81,voucher:{id:12,code:'PT-B'},occurredAt:stamp,reservationCode:'DB-MAU',status:'COMPLETED'},
    {kind:'DEPOSIT_APPLIED',amount:200000,paymentMethod:null,id:82,voucher:null,occurredAt:stamp,reservationCode:'DB-MAU',status:'APPLIED'}],issues:[]};
async function render(node: React.ReactElement, open=vi.fn()) {
  let screen:any; await act(async () => { screen=create(<CashDocumentLinks.Provider value={{target:null,open,openDrawer:vi.fn()}}>{node}</CashDocumentLinks.Provider>); });
  return {screen,open,txt:()=>JSON.stringify(screen.toJSON()),button:(label:string)=>screen.root.findAllByType('btn').find((b:any)=>b.props.label===label),
    change: (label:string,value:string) => act(async()=>{screen.root.findAllByType('field').find((b:any)=>b.props.label===label).props.onChangeText(value);}),
    end:()=>act(async()=>screen.unmount())};
}

beforeEach(()=>{vi.resetAllMocks();});
describe('chứng từ, đối soát và phiên két',()=>{
  it('uses VN day and accepts only exact dates and integer đồng including zero',()=>{
    expect(vietnamDate(new Date(stamp))).toBe('2026-12-24'); expect(isCashDate('2026-02-29')).toBe(false); expect(isCashDate('2028-02-29')).toBe(true);
    expect(parseVnd('0')).toBe(0); for(const bad of ['', '-1','1e2','5.5','2,000','9007199254740992']) expect(parseVnd(bad)).toBe(null);
  });
  it('labels applied credit separately; opens the exact receipt ID not the order/payment id',async()=>{
    const t=await render(<InvoiceTracePanel data={reconciliation} invoiceId={90} />);expect(t.txt()).toContain('Khấu trừ tiền đã cọc');expect(t.txt()).toContain('không cộng lần nữa');
    t.button('Xem phiếu PT-A').props.onPress();t.button('Xem phiếu PT-B').props.onPress(); expect(t.open.mock.calls).toEqual([['voucher',11],['voucher',12]]);await t.end();
  });
  it('does not invent legacy debt',async()=>{
    const t=await render(<InvoiceTracePanel data={{...reconciliation,totals:{...reconciliation.totals,outstanding:null}}} invoiceId={90}/>);expect(t.txt()).toContain('Chưa đủ dữ liệu');await t.end();
  });
  it('lists all genuine orders and the separate booking linked to a voucher',async()=>{
    api.fetchCashVoucherSourceApi.mockResolvedValue({orders:[{id:16,code:'A'},{id:60,code:'B'}],reservation:{id:70,code:'R'},reason:null});
    const t=await render(<VoucherSourcePanel token="mock" voucher={{id:12,drawerShiftId:41,sourceCode:'WRONG'} as any}/>);
    for(const label of ['Xem hóa đơn A','Xem hóa đơn B','Xem đặt bàn R','Xem phiên két #41']) t.button(label).props.onPress();
    expect(t.open.mock.calls).toEqual([['invoice',16],['invoice',60],['reservation',70],['shift',41]]);expect(api.fetchCashVoucherSourceApi).toHaveBeenCalledWith('mock',12);await t.end();
  });
  it('never converts a manual text reference into a link',async()=>{
    api.fetchCashVoucherSourceApi.mockResolvedValue({orders:[],reservation:null,reason:'Không có liên kết xác thực'});
    const t=await render(<VoucherSourcePanel token="mock" voucher={{id:1,sourceInvoiceNumber:'MATCHING-CODE'} as any}/>);expect(t.txt()).toContain('Không có liên kết xác thực');expect(t.button('Xem hóa đơn MATCHING-CODE')).toBeUndefined();await t.end();
  });
  it('keeps daily created invoices distinct from daily transaction discrepancies; only GET',async()=>{
    api.fetchCashReconciliationApi.mockImplementation(async(_t,d)=>({date:d,activatedAt:stamp,invoiceSummary:{...reconciliation.totals,invoiceCount:1,unverifiedCount:1,outstanding:null},issues:[{code:'MISSING',message:'Thiếu phiếu thu',orderId:90,voucherId:null,sourceType:'ORDER_PAYMENT',sourceTransactionId:80}]}));
    const t = await render(<DailyReconciliationPanel token="mock" revision={0} />);
    expect(t.screen.root.findAllByType('field')).toHaveLength(0);
    expect(api.fetchCashReconciliationApi).toHaveBeenCalledWith('mock', vietnamDate());
    await act(async () => {
      t.screen.root.findAllByType('btn').find((button: any) => button.props.testID === 'reconciliation-date').props.onPress();
    });
    const picker = t.screen.root.findByType('date-picker');
    expect(picker.props.title).toBe('Chọn ngày đối soát');
    await act(async () => picker.props.onSelectDate('2026-02-29'));
    expect(api.fetchCashReconciliationApi).toHaveBeenCalledTimes(1);
    await act(async () => { picker.props.onSelectDate('2026-12-21'); picker.props.onClose(); });
    expect(t.txt()).toContain('21/12/2026');
    expect(t.txt()).toContain('Thiếu phiếu thu');
    expect(t.txt()).toContain('Chưa đủ dữ liệu');
    t.button('Xem hóa đơn #90').props.onPress();expect(t.open).toHaveBeenCalledWith('invoice',90);expect(api.fetchCashReconciliationApi).toHaveBeenLastCalledWith('mock','2026-12-21');expect(api.openCashShiftApi).not.toHaveBeenCalled();await t.end();
  });
  it('drawer shows cash only and closes only for owner/admin with required variance reason',async()=>{
    api.fetchCashShiftsApi.mockResolvedValue(mkPage([shift]));api.fetchCashShiftDetailApi.mockResolvedValue({shift,vouchers:mkPage([{id:11,code:'PT-A',direction:'RECEIPT',occurredAt:stamp,amount:300000}],25)});
    const t=await render(<CashDrawerPanel token="mock" settings={settings} revision={0} isAdmin={false} userId={8} target={{kind:'shift',id:41,serial:1}} />);
    expect(t.button('Ngân hàng')).toBeUndefined();expect(t.button('Ví')).toBeUndefined();expect(t.txt()).toContain('350.000');expect(t.txt()).not.toContain('550.000');
    await t.change('Tiền mặt đếm thực tế (đồng)','340000');expect(t.button('Xác nhận chốt phiên').props.disabled).toBe(true);
    await t.change('Lý do chênh lệch','Thiếu khi đếm');api.closeCashShiftApi.mockRejectedValueOnce(new Error('Timeout')).mockResolvedValueOnce({...shift,status:'CLOSED'});
    await act(async()=>{await t.button('Xác nhận chốt phiên').props.onPress();});await act(async()=>{await t.button('Xác nhận chốt phiên').props.onPress();});
    const a=api.closeCashShiftApi.mock.calls;expect(a).toHaveLength(2);expect(a[0][2]).toEqual(a[1][2]);expect(a[0][2]).toMatchObject({countedCash:340000,varianceReason:'Thiếu khi đếm'});
    t.button('Xem phiếu PT-A').props.onPress();expect(t.open).toHaveBeenCalledWith('voucher',11);await t.end();
    const other=await render(<CashDrawerPanel token="mock" settings={settings} revision={0} isAdmin={false} userId={11} target={{kind:'shift',id:41,serial:1}}/>);expect(other.button('Xác nhận chốt phiên')).toBeUndefined();await other.end();
  });
  it('opens a new cash shift with zero float and posts exactly once on duplicate tap',async()=>{
    api.fetchCashShiftsApi.mockResolvedValue(mkPage([]));api.fetchCashShiftDetailApi.mockResolvedValue({shift,vouchers:mkPage([])});api.openCashShiftApi.mockResolvedValue(shift);
    const t=await render(<CashDrawerPanel token="mock" settings={settings} revision={0} isAdmin={true} userId={12} target={null}/>);
    await t.change('Tiền có sẵn khi mở phiên (đồng)','0');await act(async()=>{const press=t.button('Mở phiên két').props.onPress;press();press();});expect(api.openCashShiftApi).toHaveBeenCalledTimes(1);expect(api.openCashShiftApi.mock.calls[0][1]).toMatchObject({accountId:2,openingFloat:0});await t.end();
  });
});
