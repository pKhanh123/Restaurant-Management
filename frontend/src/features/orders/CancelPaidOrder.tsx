import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { OrderInvoiceDetailDto, PaymentMethod } from '../../api/contracts';
import { createSalesReturnApi } from '../../api/salesReturns';
import { useAuth } from '../../contexts/AuthContext';
import { IdempotencyKeyStore } from '../../lib/idempotency';
import { Button, Field, InlineAlert } from '../../ui';
import { CashbookAccountChoice } from '../cashbook/CashbookAccountChoice';
import { CancellationDisposition } from './CancellationDisposition';

export function CancelPaidOrder({ order, onComplete, disabled = false }: { order: OrderInvoiceDetailDto;
  onComplete: (result:{returnCode:string;refundedAmount:number}) => void; disabled?:boolean }) {
  const { token, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [disposition, setDisposition] = useState<'RESTOCK' | 'DISCARD'>();
  const [choices,setChoices] = useState<Record<number,'RESTOCK'|'DISCARD'>>({});
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [account, setAccount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const keys = useRef(new IdempotencyKeyStore());
  if (user?.role !== 'ADMIN' || order.paymentStatus !== 'PAID' || !['PENDING','PREPARING','READY'].includes(order.status)) return null;
  const submit = async () => {
    if (busy || disabled) return;
    if (reason.trim().length < 3 || (!disposition && order.items.some(item=>!choices[item.id]))) { setError('Ghi lý do và xác nhận cách xử lý kho.'); return; }
    const input = { orderId: order.id, cancelUnserved: true, inventoryDisposition: disposition, ...(Object.keys(choices).length ? {inventoryDispositions:Object.entries(choices).map(([id,disposition])=>({orderItemId:Number(id),disposition}))} : {}),
      lines: order.items.map(item => ({ orderItemId: item.id, quantity: item.quantity })),
      refundMethod: method, financialAccountId: account, note: reason.trim() };
    const key = keys.current.get(JSON.stringify(input)); setBusy(true); setError('');
    try { const result=await createSalesReturnApi(token, input, key); keys.current.complete(key); onComplete(result); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Không thể hủy và hoàn tiền.'); }
    finally { setBusy(false); }
  };
  return <View style={{ gap: 8 }}>
    <Button variant="danger" label={open ? 'Đóng hủy và hoàn tiền' : 'Dừng phục vụ và hoàn tiền'} disabled={busy || disabled} onPress={() => setOpen(value => !value)} />
    {open && <>
      <Text>Hoàn toàn bộ {order.finalAmount.toLocaleString('vi-VN')} đ, gồm phí giao. Chứng từ thu gốc được giữ để đối soát.</Text>
      <Field label="Lý do hủy và hoàn tiền" value={reason} onChangeText={setReason} editable={!busy && !disabled} />
      <CancellationDisposition value={disposition} onChange={value=>{setDisposition(value);setChoices({});}} disabled={busy || disabled} lines={order.items.map(item=>({id:item.id,name:item.menuItemName}))} choices={choices} onLineChange={(id,value)=>setChoices(old=>({...old,[id]:value}))} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{(['CASH','BANK_TRANSFER','CREDIT_CARD','E_WALLET'] as const).map(value =>
        <Button key={value} label={{ CASH:'Tiền mặt', BANK_TRANSFER:'Chuyển khoản', CREDIT_CARD:'Thẻ', E_WALLET:'Ví điện tử' }[value]}
          variant={method === value ? 'primary' : 'secondary'} disabled={busy || disabled} onPress={() => { setMethod(value); setAccount(null); }} />)}</View>
      <CashbookAccountChoice token={token} paymentMethod={method} value={account} onChange={setAccount} />
      {!!error && <InlineAlert message={error} />}
      <Button variant="danger" label="Xác nhận dừng phục vụ và hoàn tiền" loading={busy} onPress={() => void submit()} />
    </>}
  </View>;
}
