import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Field, InlineAlert, Surface } from '../../ui';
import { closeCashShiftApi, fetchCashShiftDetailApi, fetchCashShiftsApi, openCashShiftApi, type CashbookSettingsDto } from '../../api/cashbook';
import type { CashDrawerDetail, CashDrawerShift, CashPage } from '../../api/cashTrace';
import { useCashDocumentLinks, type CashTarget } from '../../navigation/CashDocumentLinks';
import { IdempotencyKeyStore } from '../../lib/idempotency';
import { MoneyLine, parseVnd, TraceText, traceActions, traceStack, vnd, vnStamp } from './CashTraceParts';
import { defaultCashDrawerAccount } from './cashbookViewModel';

const shiftKeys = new IdempotencyKeyStore();
interface Props { token: string | null; userId?: number; isAdmin: boolean; settings: CashbookSettingsDto | null; revision: number; target: CashTarget | null; drawerChange?: {shiftId: number; accountId: number; revision: string} | null; voucherChange?: { accountIds: number[] } | null; reconnectRevision?: number }
const pageCount = (total: number, size: number) => Math.max(1, Math.ceil(total / size));
function Pages({ page,total,size,go }: { page:number; total:number; size:number; go:(n:number)=>void }) {
  const pages = pageCount(total,size);
  return pages <= 1 ? null : <View style={traceActions}><Button label="Trước" variant="quiet" disabled={page <= 1} onPress={() => go(page-1)} /><TraceText>Trang {page}/{pages}</TraceText><Button label="Sau" variant="quiet" disabled={page >= pages} onPress={() => go(page+1)} /></View>;
}
export function CashDrawerPanel({ token, userId, isAdmin, settings, revision, target, drawerChange, voucherChange, reconnectRevision }: Props) {
  const { open } = useCashDocumentLinks();
  const accounts = settings?.accounts.filter(a => a.type === 'CASH') || [];
  const [chosen, setChosen] = useState<number | null>(null);
  const account = accounts.find(a => a.id === chosen) ?? defaultCashDrawerAccount(accounts)
    ?? (accounts.every(a => !a.isActive) ? accounts[0] : undefined);
  const accountId = account?.id;
  const [page,setPage] = useState(1); const [vPage,setVPage] = useState(1);
  const [id,setId] = useState<number | null>(target?.kind === 'shift' ? target.id : null);
  const [rows,setRows] = useState<CashPage<CashDrawerShift> | null>(null); const [detail,setDetail] = useState<CashDrawerDetail | null>(null);
  const [listError,setListError] = useState(''); const [detailError,setDetailError] = useState(''); const [error,setError] = useState('');
  const [opening,setOpening] = useState(''); const [counted,setCounted] = useState(''); const [reason,setReason] = useState('');
  const [busy,setBusy] = useState(false); const latch = useRef(false);
  const [reload,setReload] = useState(0);
  const [stale,setStale] = useState(false);
  const [loadingDetail,setLoadingDetail] = useState(false);
  const changed = useRef(0);
  const [listChange, setListChange] = useState(0);
  const seen = useRef({ drawerChange, voucherChange, reconnectRevision, token });
  const refresh = () => { setReload(n => n+1); };
  useEffect(() => {
    const previous = seen.current;
    seen.current = { drawerChange, voucherChange, reconnectRevision, token };
    const remoteDrawer = previous.drawerChange !== drawerChange && drawerChange?.accountId === accountId;
    const remoteVoucher = previous.voucherChange !== voucherChange && accountId != null && voucherChange?.accountIds.includes(accountId);
    const reconnected = previous.reconnectRevision !== reconnectRevision || previous.token !== token;
    if (remoteDrawer || remoteVoucher || reconnected) setListChange(i => i+1);
    if (id != null && ((previous.drawerChange !== drawerChange && drawerChange?.shiftId === id) || remoteVoucher || reconnected)) {
      changed.current++; setStale(true);
    }
  }, [id, accountId, drawerChange, voucherChange, reconnectRevision, token]);
  useEffect(() => {
    if (target?.kind === 'shift') { setId(target.id); setStale(false); setDetail(null); setVPage(1); setCounted(''); setReason(''); setError(''); }
  }, [target]);
  useEffect(() => {
    let alive = true; setRows(null); setListError(''); if (accountId == null) return;
    fetchCashShiftsApi(token,accountId,page).then(r => { if (alive) setRows(r); }).catch(e => { if (alive) setListError(e.message || 'Không tải được danh sách phiên.'); });
    return () => { alive = false; };
  }, [accountId,page,token,revision,reload,listChange]);
  useEffect(() => {
    let alive = true; setDetailError('');
    if (!id) { setLoadingDetail(false); return; }
    const revisionAtRequest = changed.current; setLoadingDetail(true);
    fetchCashShiftDetailApi(token,id,vPage).then(r => { if (alive && r.shift.id === id) { setDetail(r); setChosen(r.shift.accountId); setStale(revisionAtRequest !== changed.current); } }).catch(e => { if (alive) { setStale(true); setDetailError(e.message || 'Không tải được phiên két.'); } }).finally(() => { if (alive) setLoadingDetail(false); });
    return () => { alive = false; };
  }, [id,vPage,token,reload]);
  const chooseAccount = (newId: number) => {
    if (newId === accountId && id == null) return;
    if (newId !== accountId) setRows(null);
    setId(null); setDetail(null); setStale(false); setChosen(newId); setPage(1); setOpening(''); setError('');
  };
  const chooseShift = (newId:number) => { setId(newId); setStale(false); setVPage(1); setCounted(''); setReason(''); setError(''); };
  const shift = detail?.shift.id === id ? detail.shift : null;
  const openingValue = parseVnd(opening); const countedValue = parseVnd(counted);
  const variance = shift && countedValue !== null ? countedValue - shift.expectedCash : null;
  const reasonRequired = variance !== null && variance !== 0;
  const canClose = !!shift && shift.status === 'OPEN' && (isAdmin || shift.openedBy.id === userId);
  const activeShift = rows?.items.find(item => item.status === 'OPEN');
  const closedShifts = rows?.items.filter(item => item.status === 'CLOSED') ?? [];
  const canOpen = !!account?.isActive && !!settings?.activatedAt && rows?.page === 1 && !activeShift;
  const save = async (action:'open'|'close') => {
    if (latch.current || !userId || !account ||
      (action === 'open' ? !canOpen || openingValue == null : !shift || !canClose || stale || loadingDetail || countedValue == null || (reasonRequired && !reason.trim()))) return;
    const closingReason = reasonRequired ? reason.trim() : undefined;
    const input = action === 'open' ? [userId,action,account.id,openingValue] : [userId,action,shift!.id,countedValue,closingReason,shift!.expectedCash];
    const requestId = shiftKeys.get(JSON.stringify(input));
    latch.current = true; setBusy(true); setError('');
    try {
      const saved = action === 'open' ? await openCashShiftApi(token,{accountId:account.id,openingFloat:openingValue!,requestId}) :
        await closeCashShiftApi(token,shift!.id,{countedCash:countedValue!,varianceReason:closingReason,expectedCash:shift!.expectedCash,requestId});
      shiftKeys.complete(requestId); setOpening(''); chooseShift(saved.id); setPage(1); refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Không ghi nhận được thay đổi.'); refresh(); }
    finally { setBusy(false); latch.current = false; }
  };
  return <Surface style={{ padding: 16, ...traceStack }}>
    <TraceText title>Ca tiền mặt</TraceText>
    {!settings ? <TraceText>Đang tải tài khoản quỹ…</TraceText> : accounts.length === 0 ? <TraceText>Chưa có tài khoản tiền mặt.</TraceText> :
      accounts.length === 1 ? <TraceText>{accounts[0].name}{!accounts[0].isActive ? ' (ngừng dùng)' : ''}</TraceText> :
        <>
          <TraceText>Chọn quỹ tiền mặt</TraceText>
          <View style={traceActions}>{accounts.map(a => <Button key={a.id} label={a.name + (!a.isActive ? ' (ngừng dùng)' : '')} variant={account?.id === a.id ? 'primary' : 'secondary'} disabled={busy} onPress={() => chooseAccount(a.id)} />)}</View>
        </>}
    {error ? <InlineAlert message={error} /> : null}
    <Button label="Làm mới phiên két" variant="quiet" disabled={busy} onPress={refresh} />
    {id != null ? <>
      <Button label="Về danh sách phiên" variant="secondary" disabled={busy} onPress={() => { setId(null);setStale(false);setError(''); }} />
      {stale && <InlineAlert tone="warning" message="Dữ liệu đã đổi ở máy khác. Làm mới phiên két trước khi chốt; số đếm và lý do đang nhập được giữ." />}
      {detailError ? <InlineAlert message={detailError} /> : !shift ? <TraceText>Đang tải chi tiết phiên…</TraceText> : <>
        <TraceText title>Phiên #{shift.id} · {shift.status === 'OPEN' ? 'Đang mở' : 'Đã chốt'}</TraceText>
        <TraceText>Mở lúc {vnStamp(shift.openedAt)} · {shift.openedBy.name}</TraceText>
        {shift.closedAt && <TraceText>Chốt lúc {vnStamp(shift.closedAt)} · {shift.closedBy?.name || 'Chưa rõ người xác nhận'}</TraceText>}
        <MoneyLine label="Tồn đầu phiên" amount={shift.openingFloat} /><MoneyLine label="Tiền mặt thu trong phiên" amount={shift.cashReceipts} />
        <MoneyLine label="Tiền mặt chi trong phiên" amount={shift.cashPayments} /><MoneyLine label="Tiền dự kiến trong két" amount={shift.expectedCash} />
        {shift.status === 'CLOSED' ? <><MoneyLine label="Đã đếm thực tế" amount={shift.countedCash} /><MoneyLine label="Chênh lệch (thực đếm − dự kiến)" amount={shift.variance} />
          {shift.varianceReason && <TraceText>Lý do: {shift.varianceReason}</TraceText>}</> : canClose ? <>
          <Field label="Tiền mặt đếm thực tế (đồng)" testID="drawer-counted" value={counted} editable={!busy} keyboardType="number-pad" onChangeText={setCounted} error={counted !== '' && countedValue === null ? 'Nhập số nguyên không âm, không có dấu phân cách.' : undefined} />
          {variance !== null && <MoneyLine label="Chênh lệch nếu chốt" amount={variance} />}
          {reasonRequired && <Field label="Lý do chênh lệch" testID="drawer-variance-reason" maxLength={500} value={reason} editable={!busy} onChangeText={setReason} multiline />}
          <Button testID="drawer-close" label="Xác nhận chốt phiên" loading={busy} disabled={stale || loadingDetail || countedValue === null || (reasonRequired && !reason.trim())} onPress={() => void save('close')} />
        </> : <TraceText>Chỉ người mở phiên hoặc quản trị viên được chốt.</TraceText>}
        <TraceText title>Phiếu tiền mặt thuộc phiên</TraceText>
        {detail!.vouchers.items.length === 0 && <TraceText>Không có phiếu tiền mặt gắn với phiên này.</TraceText>}
        {detail!.vouchers.items.map(v => <View key={v.id} style={traceStack}><TraceText>{v.direction === 'RECEIPT' ? 'Thu' : 'Chi'} · {vnd(v.amount)} · {vnStamp(v.occurredAt)}</TraceText><Button variant="secondary" label={'Xem phiếu ' + v.code} disabled={busy} onPress={() => open('voucher',v.id)} /></View>)}
        <Pages page={vPage} total={detail!.vouchers.total} size={detail!.vouchers.pageSize} go={setVPage} />
      </>}
    </> : account && <>
      {!settings?.activatedAt && <TraceText>Phải kích hoạt Sổ quỹ trước khi mở phiên.</TraceText>}
      {listError ? <InlineAlert message={listError} /> : !rows ? <TraceText>Đang tải danh sách phiên…</TraceText> : <>
        {activeShift && <View style={traceStack}>
          <TraceText title>Ca đang mở</TraceText>
          <TraceText>Mở lúc {vnStamp(activeShift.openedAt)} · {activeShift.openedBy.name}</TraceText>
          <MoneyLine label="Tiền dự kiến trong két" amount={activeShift.expectedCash} />
          <Button label={isAdmin || activeShift.openedBy.id === userId ? 'Kiểm đếm và chốt ca' : 'Xem ca đang mở'}
            disabled={busy} onPress={() => chooseShift(activeShift.id)} />
        </View>}
        {canOpen && <><Field label="Tiền có sẵn khi mở phiên (đồng)" testID="drawer-opening" value={opening} keyboardType="number-pad" onChangeText={setOpening} editable={!busy} error={opening !== '' && openingValue === null ? 'Nhập số nguyên không âm, không có dấu phân cách.' : undefined} /><Button testID="drawer-open" label="Mở phiên két" loading={busy} disabled={openingValue === null} onPress={() => void save('open')} /></>}
        {closedShifts.length > 0 && <TraceText title>Lịch sử phiên của {account.name}</TraceText>}
        {rows.items.length === 0 && <TraceText>Chưa có phiên két. Phiếu cũ không được tự gán vào phiên mới.</TraceText>}
        {closedShifts.map(s => <View key={s.id} style={traceStack}><TraceText>{vnStamp(s.openedAt)} · {s.openedBy.name}</TraceText><Button variant="secondary" label={`Phiên #${s.id} · Đã chốt`} disabled={busy} onPress={() => chooseShift(s.id)} /></View>)}
        <Pages page={rows.page} total={rows.total} size={rows.pageSize} go={setPage} />
      </>}
    </>}
  </Surface>;
}
