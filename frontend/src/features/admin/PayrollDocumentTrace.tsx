import React,{useEffect,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {Button} from '../../ui/Button';
import {useTheme} from '../../contexts/ThemeContext';
import {useCashDocumentLinks} from '../../navigation/CashDocumentLinks';
import type {EmployeePayrollDetailDto,EmployeePayrollLineDto,EmployeePayrollPaymentDto} from '../../api/employeePayroll';
import {formatPayrollVnd} from './employeePayrollViewModel';

function Label({children}:{children:React.ReactNode}) {
  const {theme}=useTheme();
  return <Text style={{color:theme.textPrimary,flexShrink:1}}>{children}</Text>;
}
const stamp=(v:unknown)=>typeof v==='string' && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}) : 'Chưa ghi nhận';
const at=(min:unknown)=>typeof min==='number' && Number.isFinite(min) ? String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0'):'—';
export function PayrollFrozenShifts({line}:{line:EmployeePayrollLineDto}) {
  const [opened,setOpened]=useState<string|null>(null);
  const rows=line.sourceSnapshot?.scheduledOccurrences;
  const attendance=Array.isArray(line.sourceSnapshot?.attendanceSessions)?line.sourceSnapshot.attendanceSessions:[];
  return <View style={{gap:5}}><Label>Ca làm theo lịch tại lúc tính</Label>
    {!Array.isArray(rows) ? <Label>Kỳ cũ chưa lưu chi tiết từng ca; không lấy lịch hiện tại để thay thế.</Label> :
    rows.length===0 ? <Label>Không có ca theo lịch trong kỳ.</Label> : rows.filter(s=>s && typeof s==='object').map((s,i)=>{const key=s.ruleId+':'+s.workDate+':'+i;const linked=attendance.filter(a=>a && Number.isInteger(s.ruleId) && a.scheduleRuleId===s.ruleId && a.scheduleDate===s.workDate);return <View key={key}><Pressable accessibilityRole="button" accessibilityState={{expanded:opened===key}} testID={'payroll-plan-'+s.ruleId+'-'+s.workDate} onPress={()=>setOpened(opened===key?null:key)} style={{paddingVertical:6}}><Label>{s.workDate} · {s.shiftName??'Chưa lưu tên ca'} · {at(s.startMinute)}–{at(s.endMinute)}</Label></Pressable>{opened===key && <><Label>Phiên chấm công gắn đúng ca trong bản chụp</Label>{linked.length===0?<Label>Không có phiên liên kết trong bản chụp; không suy là vắng mặt.</Label>:linked.map((a,j)=><Label key={a.id??j}>Phiên #{a.id} · Vào {stamp(a.checkInAt)} · Ra {stamp(a.checkOutAt)}</Label>)}</>}</View>;})}
  </View>;
}
export function PayrollAdjustmentEvidence({entry}:{entry:EmployeePayrollLineDto['adjustments'][number]}) {
  const [show,setShow]=useState(false);
  return <View><Pressable accessibilityRole="button" accessibilityState={{expanded:show}} testID={'payroll-adjustment-evidence-'+entry.id} onPress={()=>setShow(!show)} style={{paddingVertical:6}}><Label>{show?'Đóng chi tiết điều chỉnh':'Chi tiết điều chỉnh'}</Label></Pressable>{show&&<><Label>Người ghi: {entry.createdBy?.name??'Chưa lưu'} · {stamp(entry.createdAt)} · {entry.reason}</Label>{entry.reversedAt&&<Label>Người đảo: {entry.reversedBy?.name??'Chưa lưu'} · {stamp(entry.reversedAt)} · {entry.reverseReason??'Chưa lưu lý do'}</Label>}</>}</View>;
}
export function PayrollVoucherButtons({payment}:{payment:EmployeePayrollPaymentDto}) {
  const {open}=useCashDocumentLinks();
  const [show,setShow]=useState(false);
  return <View style={{flexDirection:'row',flexWrap:'wrap',gap:4}}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:show}} testID={'payroll-payment-evidence-'+payment.id} onPress={()=>setShow(!show)} style={{paddingVertical:6}}><Label>{show?'Đóng chi tiết lần chi':'Chi tiết lần chi'}</Label></Pressable>
    {show&&<View><Label>Người ghi: {payment.createdBy?.name??'Chưa lưu'} · {stamp(payment.paidAt)}</Label>{payment.reversedAt&&<Label>Người đảo: {payment.reversedBy?.name??'Chưa lưu'} · {stamp(payment.reversedAt)} · {payment.reverseReason??'Chưa lưu lý do'}</Label>}{payment.note&&<Label>Ghi chú: {payment.note}</Label>}</View>}
    {payment.voucher?<Button variant="quiet" testID={'payroll-voucher-'+payment.voucher.id} label={'Mở phiếu chi '+payment.voucher.code} onPress={()=>open('voucher',payment.voucher!.id)}/>:<Label>Chưa có phiếu chi liên kết.</Label>}
    {payment.reversalVoucher?<Button variant="quiet" testID={'payroll-reversal-'+payment.reversalVoucher.id} label={'Mở phiếu đảo '+payment.reversalVoucher.code} onPress={()=>open('voucher',payment.reversalVoucher!.id)}/>:null}
  </View>;
}
// Mounted ONLY inside an admin-accessible payroll voucher. Never reconstruct historical links from names or amounts.
export function PayrollVoucherOrigin({token,voucherId}:{token:string|null;voucherId:number}){
  const [opened,setOpened]=useState(false);
  const [result,setResult]=useState<{detail:EmployeePayrollDetailDto; line:EmployeePayrollLineDto; paymentId:number}|null>(null);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!opened) return;
    let live=true; setResult(null);setError('');
    (async()=>{
      const {fetchVoucherPayrollLinkApi,fetchEmployeePayrollDetailApi}=await import('../../api/employeePayroll');
      const link=await fetchVoucherPayrollLinkApi(token,voucherId);
      if(!link) throw Error('Không có liên kết kỳ lương đã xác thực cho phiếu này.');
      const detail=await fetchEmployeePayrollDetailApi(token,link.batchId);
      const line=detail.lines.find(l=>l.id===link.lineId && l.payments.some(p=>p.id===link.paymentId));
      if(!line) throw Error('Không xác minh được dòng lương nguồn. Hãy tải lại.');
      if(live) setResult({detail,line,paymentId:link.paymentId});
    })().catch(e=>{if(live)setError(e instanceof Error?e.message:'Không tải được kỳ lương.');});
    return ()=>{live=false;};
  },[opened,voucherId,token,attempt]);
  return <View style={{gap:8}}>
    <Button testID="cash-open-payroll" variant="secondary" label={opened?'Đóng kỳ lương nguồn':'Mở kỳ lương nguồn'} onPress={()=>setOpened(v=>!v)}/>
    {opened && (error ? <><Label>{error}</Label><Button label="Thử lại" onPress={()=>setAttempt(n=>n+1)}/></> : !result ? <Label>Đang mở kỳ lương…</Label> :
    <View style={{gap:6}}><Label>{result.detail.name} · {result.detail.code}</Label>
      <Label>{result.line.employeeName} · {result.line.employeeCode} · {result.detail.periodStart} → {result.detail.periodEnd}</Label>
      <Label>Thực nhận: {formatPayrollVnd(result.line.netAmount)} · Đã trả ròng: {formatPayrollVnd(result.line.paidAmount)} · Còn cần trả: {formatPayrollVnd(result.line.remainingAmount)}</Label>
      <PayrollFrozenShifts line={result.line}/>
      <Label>Điều chỉnh: {result.line.adjustments.length}</Label>
      {result.line.adjustments.map(a=><Label key={a.id}>{a.type==='BONUS'?'Thưởng':'Khấu trừ'} · {formatPayrollVnd(a.amount)} · {a.reason}{a.reversedAt?' · Đã đảo':''}</Label>)}
      {result.line.payments.map(p=><View key={p.id}><Label>{p.id===result.paymentId?'Lần chi nguồn':'Lần chi khác'} · {formatPayrollVnd(p.amount)} · {p.status==='REVERSED'?'Đã đảo':'Đã ghi nhận'}</Label><PayrollVoucherButtons payment={p}/></View>)}
    </View>)}
  </View>;
}
