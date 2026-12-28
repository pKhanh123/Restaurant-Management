import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Calendar } from 'lucide-react-native';
import { Button, InlineAlert, Surface } from '../../ui';
import type { CashEntryKind, CashIssue, CashReconciliation, InvoiceReconciliation, VoucherSource } from '../../api/cashTrace';
import { fetchCashReconciliationApi, fetchCashVoucherSourceApi, type CashVoucherDto } from '../../api/cashbook';
import { useCashDocumentLinks } from '../../navigation/CashDocumentLinks';
import { DatePickerModal } from '../reports/DatePickerModal';
import { isCashDate, MoneyLine, TraceText, traceActions, traceStack, vietnamDate, vnd, vnStamp } from './CashTraceParts';

const kinds: Record<CashEntryKind, string> = {
  PAYMENT: 'Thanh toán hóa đơn', DEPOSIT_APPLIED: 'Cọc áp vào hóa đơn', DEPOSIT_RECEIVED: 'Đã nhận cọc đặt bàn',
  DEPOSIT_REFUND: 'Hoàn cọc đặt bàn', SALES_REFUND: 'Hoàn tiền hàng'
};
const methodLabels: Record<string, string> = { CASH:'Tiền mặt', BANK_TRANSFER:'Chuyển khoản', TRANSFER:'Chuyển khoản', CREDIT_CARD:'Thẻ', CARD:'Thẻ', E_WALLET:'Ví điện tử' };
const statusLabels: Record<string, string> = { COMPLETED:'Hoàn tất', SUCCESS:'Thành công', SUCCEEDED:'Thành công', PAID:'Đã thanh toán',
  CONFIRMED:'Đã xác nhận', DECLARED: 'Khách báo đã chuyển', PENDING: 'Đang chờ', REJECTED:'Bị từ chối', CANCELLED: 'Đã hủy', VOIDED:'Đã vô hiệu', REFUNDED:'Đã hoàn', APPLIED:'Đã áp dụng', APPLIED_TO_BILL:'Đã áp dụng', POSTED:'Đã ghi sổ' };

export function CashIssueList({ issues, currentInvoice }: { issues: CashIssue[]; currentInvoice?: number }) {
  const { open } = useCashDocumentLinks();
  return <View style={traceStack}>{issues.map((item, i) => <View key={[item.code,item.sourceTransactionId,item.orderId,item.voucherId,i].join(':')} style={traceStack}>
    <InlineAlert message={item.message} />
    <View style={traceActions}>
      {item.orderId != null && item.orderId !== currentInvoice && <Button variant="secondary" label={'Xem hóa đơn #' + item.orderId} onPress={() => open('invoice', item.orderId!)} />}
      {item.voucherId != null && <Button variant="secondary" label={'Xem phiếu #' + item.voucherId} onPress={() => open('voucher', item.voucherId!)} />}
    </View>
  </View>)}</View>;
}

export function InvoiceTracePanel({ data, invoiceId }: { data?: InvoiceReconciliation; invoiceId: number }) {
  const { open } = useCashDocumentLinks();
  return <Surface level="sunken" style={{ padding: 12, ...traceStack }}><TraceText title>Đối soát hóa đơn</TraceText>
    {!data ? <TraceText>Chưa có dữ liệu đối soát cho hóa đơn này. Trạng thái thanh toán không thay thế chứng từ thu tiền.</TraceText> : <>
      {data.reservationId != null && <Button variant="secondary" label={'Xem đặt bàn nguồn #' + data.reservationId} onPress={() => open('reservation', data.reservationId!)} />}
      <MoneyLine label="Tiền hóa đơn" amount={data.totals.invoiceAmount} />
      <MoneyLine label="Thu trực tiếp" amount={data.totals.directReceived} />
      <MoneyLine label="Cọc đã áp dụng" amount={data.totals.depositApplied} />
      <MoneyLine label="Số tiền phải hoàn" amount={data.totals.refundDue} />
      <MoneyLine label="Đã hoàn tiền hàng" amount={data.totals.refunded} />
      <MoneyLine label="Thực thu ròng của hóa đơn" amount={data.totals.netReceived} />
      <MoneyLine label="Còn phải thu" amount={data.totals.outstanding} />
      {data.issues.length > 0 && <CashIssueList issues={data.issues} currentInvoice={invoiceId} />}
      <TraceText title>Lịch sử giao dịch &amp; chứng từ</TraceText>
      {data.entries.length === 0 && <TraceText>Không có giao dịch liên kết. Không suy ra đã thu tiền từ trạng thái đơn.</TraceText>}
      {data.entries.map(entry => <View key={entry.kind + ':' + entry.id} style={{ ...traceStack, paddingVertical: 6 }}>
        <TraceText title>{kinds[entry.kind]} · {vnd(entry.amount)}</TraceText>
        <TraceText>{[vnStamp(entry.occurredAt), entry.paymentMethod && (methodLabels[entry.paymentMethod] || entry.paymentMethod), statusLabels[entry.status] || entry.status, entry.reservationCode].filter(Boolean).join(' · ')}</TraceText>
        {entry.kind === 'DEPOSIT_APPLIED' && <TraceText>Khấu trừ tiền đã cọc, không phát sinh lần thu mới.</TraceText>}
        {(entry.kind === 'DEPOSIT_RECEIVED' || entry.kind === 'DEPOSIT_REFUND') && <TraceText>Lịch sử của đặt bàn, không cộng lần nữa vào tiền thu hóa đơn.</TraceText>}
        {entry.kind === 'SALES_REFUND' && <Button variant="secondary" label={'Xem phiếu trả hàng #' + entry.id} onPress={() => open('return',entry.id)} />}
        {entry.voucher ? <Button variant="secondary" label={'Xem phiếu ' + entry.voucher.code} onPress={() => open('voucher', entry.voucher!.id)} /> :
          entry.kind !== 'DEPOSIT_APPLIED' && <TraceText>Không có phiếu liên kết.</TraceText>}
      </View>)}
    </>}
  </Surface>;
}

export function VoucherSourcePanel({ token, voucher }: { token: string | null; voucher: CashVoucherDto }) {
  const { open } = useCashDocumentLinks();
  const [data, setData] = useState<VoucherSource | null>(null);
  const [error, setError] = useState(''); const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true; setData(null); setError('');
    fetchCashVoucherSourceApi(token, voucher.id).then(value => { if (alive) setData(value); }).catch(e => { if (alive) setError(e.message || 'Không tải được chứng từ nguồn.'); });
    return () => { alive = false; };
  }, [token, voucher.id, retry]);
  return <View style={traceStack}><TraceText title>Liên kết đối soát</TraceText>
    {error ? <><InlineAlert message={error} /><Button variant="quiet" label="Tải lại liên kết" onPress={() => setRetry(n => n + 1)} /></> : !data ? <TraceText>Đang tìm chứng từ nguồn…</TraceText> : <>
      {data.procurement?.purchaseReceipt && <Button variant="secondary" label={'Xem phiếu nhập ' + data.procurement.purchaseReceipt.code} onPress={() => open('purchaseReceipt',data.procurement!.purchaseReceipt!.id)} />}
      {data.procurement?.purchaseReturn && <Button variant="secondary" label={'Xem phiếu trả NCC ' + data.procurement.purchaseReturn.code} onPress={() => open('purchaseReturn',data.procurement!.purchaseReturn!.id)} />}
      {data.procurement?.supplier && <Button variant="secondary" label={'Xem nhà cung cấp ' + data.procurement.supplier.code} onPress={() => open('supplier',data.procurement!.supplier!.id)} />}
      {data.salesReturn && <Button variant="secondary" label={'Xem phiếu trả hàng ' + data.salesReturn.code} onPress={() => open('return', data.salesReturn!.id)} />}
      {data.orders.map(order => <Button key={order.id} variant="secondary" label={'Xem hóa đơn ' + order.code} onPress={() => open('invoice', order.id)} />)}
      {data.reservation && <Button variant="secondary" label={'Xem đặt bàn ' + data.reservation.code} onPress={() => open('reservation', data.reservation!.id)} />}
      {data.reason ? <TraceText>{data.reason}</TraceText> : data.orders.length === 0 && !data.reservation && !data.procurement && <TraceText>Không có liên kết đến hóa đơn hoặc đặt bàn.</TraceText>}
    </>}
    {voucher.drawerShiftId != null ? <Button variant="secondary" label={'Xem phiên két #' + voucher.drawerShiftId} onPress={() => open('shift',voucher.drawerShiftId!)} /> :
      voucher.account?.type === 'CASH' || (!voucher.account && voucher.paymentMethod === 'CASH') ? <TraceText>Tiền mặt · Không gắn phiên két.</TraceText> :
      voucher.account || voucher.paymentMethod ? <TraceText>Không phải tiền mặt trong két.</TraceText> : null}
  </View>;
}

export function DailyReconciliationPanel({ token, revision }: { token: string | null; revision: number }) {
  const [date, setDate] = useState(() => vietnamDate()); const [retry, setRetry] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [result, setResult] = useState<CashReconciliation | null>(null); const [error, setError] = useState('');
  const displayDate = date.split('-').reverse().join('/');
  useEffect(() => {
    let alive = true; setResult(null); setError('');
    fetchCashReconciliationApi(token, date).then(value => { if (alive) setResult(value); }).catch(e => { if (alive) setError(e.message || 'Không tải được đối soát.'); });
    return () => { alive = false; };
  }, [token,date,retry,revision]);
  return <Surface style={{ padding: 16, ...traceStack }}><TraceText title>Đối soát bán hàng và đặt bàn</TraceText>
    <TraceText>Kiểm tra các lần thu, hoàn và phiếu liên quan theo ngày Việt Nam. Màn hình chỉ tra cứu; không tự tạo phiếu bù.</TraceText>
    <View style={traceActions}>
      <Button testID="reconciliation-date" variant="secondary" icon={Calendar} label={`Ngày đối soát · ${displayDate}`} onPress={() => setPickerOpen(true)} />
      <Button variant="quiet" label="Kiểm tra lại" onPress={() => setRetry(n => n + 1)} />
    </View>
    <DatePickerModal visible={pickerOpen} title="Chọn ngày đối soát" selectedDate={date}
      onSelectDate={value => { if (isCashDate(value)) setDate(value); }} onClose={() => setPickerOpen(false)} />
    {error ? <InlineAlert message={error} /> : !result || result.date !== date ? <TraceText>Đang đối soát…</TraceText> : <>
      <TraceText>{result.activatedAt ? 'Sổ quỹ kích hoạt: ' + vnStamp(result.activatedAt) + '. Không yêu cầu phiếu cho thời gian trước kích hoạt.' : 'Sổ quỹ chưa kích hoạt. Không yêu cầu phiếu cho thời gian chưa ghi sổ.'}</TraceText>
      {result.invoiceSummary && <>
        <TraceText title>Hóa đơn lập ngày {displayDate} ({result.invoiceSummary.invoiceCount})</TraceText>
        <TraceText>Số liệu cập nhật đến hiện tại, không phải riêng tiền vào/ra trong ngày. Không tính hóa đơn đã hủy vào số phải thu.</TraceText>
        <MoneyLine label="Tiền hóa đơn phải thu" amount={result.invoiceSummary.invoiceAmount} />
        <MoneyLine label="Thu trực tiếp" amount={result.invoiceSummary.directReceived} />
        <MoneyLine label="Cọc đã áp dụng" amount={result.invoiceSummary.depositApplied} />
        <MoneyLine label="Đã hoàn tiền hàng" amount={result.invoiceSummary.refunded} />
        <MoneyLine label="Thực thu ròng của các hóa đơn" amount={result.invoiceSummary.netReceived} />
        <MoneyLine label="Còn phải thu" amount={result.invoiceSummary.outstanding} />
        {result.invoiceSummary.unverifiedCount > 0 && <TraceText>{result.invoiceSummary.unverifiedCount} hóa đơn chưa đủ chứng cứ để xác định còn phải thu.</TraceText>}
      </>}
      <TraceText title>Cảnh báo theo ngày giao dịch, phiếu thu/chi</TraceText>
      {result.issues.length ? <><TraceText title>{result.issues.length} mục cần kiểm tra</TraceText><CashIssueList issues={result.issues} /></> :
        <TraceText>Không phát hiện chênh lệch trong phạm vi đã kiểm tra của ngày này.</TraceText>}
    </>}
  </Surface>;
}
