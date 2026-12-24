import React,{useEffect,useState} from 'react';
import {View} from 'react-native';
import type {OrderInvoiceDetailDto} from '../../api/contracts';
import {Button,InlineAlert,Surface} from '../../ui';
import { fetchOrderInvoiceDetailApi } from '../../api/orderInvoices';
import {MoneyLine,TraceText,traceStack,vnStamp,vnd} from '../cashbook/CashTraceParts';

export function OrderPricingSnapshotPanel({invoice}:{invoice:OrderInvoiceDetailDto}) {
  const [expanded,setExpanded]=useState(false);
  const snap=invoice.pricingSnapshot;
  if(!snap){
    return invoice.voucherCode ? <TraceText>Hóa đơn cũ chưa lưu điều kiện của mã {invoice.voucherCode} tại lúc bán.</TraceText>:null;
  }
  const promo=snap.promotion;
  return <Surface level="sunken" style={{padding:12,...traceStack}}>
    <TraceText title>Giá và ưu đãi lúc đặt</TraceText>
    <MoneyLine label="Tiền món sau tùy chọn" amount={invoice.totalGoods}/>
    {promo&&<><MoneyLine label={'Giảm giá · '+promo.code} amount={invoice.discountAmount}/>
      <TraceText>{promo.title} · {promo.discountType==='PERCENTAGE'?'Giảm '+promo.discountValue+'%':'Giảm '+vnd(promo.discountValue)} · Đơn tối thiểu {vnd(promo.minOrderValue)}{promo.maxDiscount==null?'':' · Giảm tối đa '+vnd(promo.maxDiscount)}</TraceText>
    </>}
    <MoneyLine label={`VAT (${snap.vatPercent}%) sau giảm giá`} amount={invoice.vatAmount}/>
    {invoice.deliveryFee>0&&<MoneyLine label="Phí giao" amount={invoice.deliveryFee}/>}
    <Button variant="quiet" label={expanded?'Ẩn chi tiết giá':'Xem giá theo từng món'} onPress={()=>setExpanded(x=>!x)}/>
    {expanded&&<>
      <TraceText>Dữ liệu lưu tại lúc đặt, không thay đổi khi sửa bảng giá hoặc mã ưu đãi.</TraceText>
      {promo&&<TraceText>Hiệu lực của mã khi đặt: {vnStamp(promo.startsAt)} đến {vnStamp(promo.endsAt)}</TraceText>}
      {snap.lines.map((line,i)=><View key={i+':'+line.menuItemId} style={traceStack}>
        <TraceText title>{line.name} · {vnd(line.unitPrice)}/phần</TraceText>
        <TraceText>{line.priceList?.name ?? 'Giá thực đơn'} · {vnd(line.unitBase)}/phần trước tùy chọn</TraceText>
        {line.modifiers.map((m,index)=><TraceText key={index}>{m.optionName} · {m.priceDelta>0?'+':''}{vnd(m.priceDelta)}</TraceText>)}
      </View>)}
    </>}
  </Surface>;
}

export function StaffOrderPricingSnapshot({orderId,token}:{orderId:number;token:string|null}){
  const [open,setOpen]=useState(false),[error,setError]=useState(''),[data,setData]=useState<OrderInvoiceDetailDto|null>(null),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    setData(null);setError('');
    if(open&&token){
      fetchOrderInvoiceDetailApi(token,orderId).then(row=>{if(active)setData(row);}).catch(()=>{if(active)setError('Không tải được giá đã chốt.');});
    }
    return ()=>{active=false;};
  },[open,orderId,token,attempt]);
  return <View style={traceStack}>
    <Button variant="quiet" label={open?'Ẩn giá đã chốt':'Xem giá đã chốt'} onPress={()=>setOpen(v=>!v)} />
    {open&&(error?<><InlineAlert tone="warning" message={error} /><Button variant="quiet" label="Tải lại giá" onPress={()=>setAttempt(v=>v+1)}/></>:data?(data.pricingSnapshot||data.voucherCode?<OrderPricingSnapshotPanel key={data.id} invoice={data}/>:<TraceText>Đơn này chưa có chi tiết giá tại lúc đặt.</TraceText>):<TraceText>Đang tải giá đã chốt…</TraceText>)}
  </View>;
}
