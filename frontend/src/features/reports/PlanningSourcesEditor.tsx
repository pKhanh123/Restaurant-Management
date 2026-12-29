import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { planningSourcesRequest, type PlanningSourceData, type PlanningSources } from '../../api/forecasting';
import { Button, Field, InlineAlert, Surface } from '../../ui';

export function PlanningSourcesEditor({ token, onSaved }: { token:string; onSaved:()=>void }) {
  const [data,setData] = useState<PlanningSourceData>(); const [error,setError] = useState(''); const [busy,setBusy] = useState(false);
  const [calendar,setCalendar] = useState<Record<string,boolean>>({}); const [menus,setMenus] = useState<number[]>([]);
  const [leads,setLeads] = useState<Record<number,string>>({}); const [incoming,setIncoming] = useState<PlanningSources['incoming']>([]);
  const [note,setNote] = useState(''); const [confirmed,setConfirmed] = useState(false);
  useEffect(() => { let active = true;
    void planningSourcesRequest(token).then(value => {
      if (!active || !('dates' in value)) return;
      setData(value); setMenus(value.snapshot?.menuItemIds ?? value.menus.map(row=>row.id));
      setCalendar(Object.fromEntries(value.snapshot?.calendar.map(day=>[day.date,day.open]) ?? []));
      setLeads(Object.fromEntries(Object.entries(value.snapshot?.leadDaysByIngredient ?? {}).map(([id,days])=>[id,String(days)])));
      setIncoming(value.snapshot?.incoming ?? []); setNote(value.snapshot?.confirmationNote ?? '');
    },failure=>{ if(active)setError(failure instanceof Error ? failure.message : 'Không tải được nguồn.'); });
    return ()=>{ active=false; };
  },[token]);
  const save = async () => {
    if (!data || busy) return;
    if (!confirmed || data.dates.some(date=>calendar[date]===undefined)) { setError('Xác nhận đủ lịch và đã đối chiếu nguồn trước khi lưu.'); return; }
    const values = Object.entries(leads).filter(([,value])=>value.trim()!=='');
    if(values.some(([,value])=>!/^\d+$/.test(value))) { setError('Thời gian giao phải là số ngày nguyên không âm.'); return; }
    setBusy(true); setError('');
    try {
      await planningSourcesRequest(token,{ asOf:data.today,expectedRevision:data.revision,menuItemIds:menus,
        calendar:data.dates.map(date=>({ date,open:calendar[date] })), incoming,
        leadDaysByIngredient:Object.fromEntries(values.map(([id,value])=>[id,Number(value)])), confirmationNote:note, confirmed:true });
      onSaved();
    } catch(failure) { setError(failure instanceof Error ? failure.message : 'Không lưu được nguồn.'); }
    finally { setBusy(false); }
  };
  return <Surface level="sunken" style={{ padding:16,gap:12 }}>
    <Text accessibilityRole="header">Xác nhận nguồn lập kế hoạch mua</Text>
    <Text>Đối chiếu lại sau mỗi lần nhận hàng hoặc thay đổi lịch. Xác nhận chỉ có hiệu lực trong ngày; không tạo phiếu nhập và không tự thay đổi tồn.</Text>
    {!!error&&<InlineAlert message={error}/>}
    {data&&<>
      <Text>Món thuộc phạm vi lịch sử đã đối soát</Text>
      <View style={{ flexDirection:'row',flexWrap:'wrap',gap:8 }}>{data.menus.map(menu=><Button key={menu.id} label={menu.name}
        variant={menus.includes(menu.id)?'primary':'secondary'} disabled={busy} onPress={()=>setMenus(old=>old.includes(menu.id)?old.filter(id=>id!==menu.id):[...old,menu.id])}/>)}</View>
      <Text>Lịch 28 ngày đã chốt và 7 ngày kế hoạch. Mở bán nghĩa là dữ liệu các món đã chọn đầy đủ, gồm cả ngày bán 0.</Text>
      <Button label="Xác nhận toàn bộ ngày hiển thị đều mở bán" variant="secondary" disabled={busy} onPress={()=>setCalendar(Object.fromEntries(data.dates.map(date=>[date,true])))}/>
      <View style={{ flexDirection:'row',flexWrap:'wrap',gap:6 }}>{data.dates.map(date=><Button key={date}
        label={`${date}: ${calendar[date]===undefined?'Chưa xác nhận':calendar[date]?'Mở':'Đóng'}`} variant={calendar[date]?'primary':'secondary'} disabled={busy}
        onPress={()=>setCalendar(old=>({...old,[date]:old[date]===undefined?true:!old[date]}))}/>)}</View>
      <Text>Thời gian giao đã xác minh theo nguyên liệu (ngày). Để trống nếu chưa có nguồn.</Text>
      {data.ingredients.map(row=><Field key={row.id} label={`${row.name} (${row.unit})`} value={leads[row.id]??''} keyboardType="number-pad" editable={!busy}
        onChangeText={value=>setLeads(old=>({...old,[row.id]:value}))}/>)}
      <Text>Hàng đang về: chỉ thêm lô có chứng từ đặt mua; không coi phiếu nhập nháp là hàng đã đặt. Không có lô nào nghĩa là đã xác nhận không có hàng đang về.</Text>
      {incoming.map((row,index)=><View key={index} style={{ gap:8 }}>
        <Field label="Mã chứng từ / dòng đặt mua" value={row.id} editable={!busy} onChangeText={id=>setIncoming(old=>old.map((item,i)=>i===index?{...item,id}:item))}/>
        <View style={{ flexDirection:'row',flexWrap:'wrap',gap:6 }}>{data.ingredients.map(ingredient=><Button key={ingredient.id} label={ingredient.name} variant={row.ingredientId===ingredient.id?'primary':'secondary'} disabled={busy}
          onPress={()=>setIncoming(old=>old.map((item,i)=>i===index?{...item,ingredientId:ingredient.id}:item))}/>)}</View>
        {(['expected','alreadyReceived'] as const).map(key=><Field key={key} label={key==='expected'?'Số lượng đã đặt':'Số lượng đã nhận'} value={String(row[key])} keyboardType="decimal-pad" editable={!busy}
          onChangeText={value=>setIncoming(old=>old.map((item,i)=>i===index?{...item,[key]:Number(value.replace(',','.'))}:item))}/>)}
        <Field label="Ngày dự kiến nhận (YYYY-MM-DD)" value={row.eta} editable={!busy} onChangeText={eta=>setIncoming(old=>old.map((item,i)=>i===index?{...item,eta}:item))}/>
        <View style={{ flexDirection:'row',flexWrap:'wrap',gap:6 }}>{(['in-transit','received','cancelled'] as const).map(state=><Button key={state} label={{'in-transit':'Đang về',received:'Đã nhận',cancelled:'Đã hủy'}[state]} variant={row.state===state?'primary':'secondary'} disabled={busy}
          onPress={()=>setIncoming(old=>old.map((item,i)=>i===index?{...item,state}:item))}/>)}</View>
        <Button label="Bỏ dòng hàng đang về" variant="quiet" disabled={busy} onPress={()=>setIncoming(old=>old.filter((_,i)=>i!==index))}/>
      </View>)}
      <Button label="Thêm dòng hàng đang về" variant="secondary" disabled={busy||!data.ingredients.length} onPress={()=>setIncoming(old=>[...old,{id:'',ingredientId:data.ingredients[0].id,eta:data.today,expected:0,alreadyReceived:0,state:'in-transit'}])}/>
      <Field label="Nguồn đối chiếu và ghi chú (ít nhất 10 ký tự)" value={note} editable={!busy} onChangeText={setNote}/>
      <Button label={confirmed?'Đã xác nhận nguồn và lịch':'Tôi đã đối chiếu lịch, đơn mua và thời gian giao'} variant={confirmed?'primary':'secondary'} disabled={busy} onPress={()=>setConfirmed(value=>!value)}/>
      <Button label="Lưu nguồn đã xác nhận" loading={busy} onPress={()=>void save()}/>
    </>}
  </Surface>;
}
