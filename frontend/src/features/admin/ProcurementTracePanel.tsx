import React,{useEffect,useState} from 'react';
import {Text,View} from 'react-native';
import {Button,InlineAlert,Surface} from '../../ui';
import {useTheme} from '../../contexts/ThemeContext';
import {useCashDocumentLinks} from '../../navigation/CashDocumentLinks';
import {getApiBaseUrl} from '../../api/config';
type Kind='supplier'|'receipt'|'return';
type Doc={id:number;code:string};
type Voucher=Doc&{amount:number;direction:string;status:string};
type Entry={kind:'PURCHASE_RECEIPT_PAYMENT'|'SUPPLIER_PAYMENT'|'PURCHASE_RETURN_REFUND';sourceId:number;code:string|null;amount:number;status:string;receiptId:number|null;returnId:number|null;voucher:Voucher|null;reversal:Voucher|null};
type Data={supplier:Doc|null;supplierTotals?:{receiptPayable:number;paidOnReceipt:number;paidUnallocated:number;returnsPayable:number;supplierRefunds:number;returnNetCredit:number;missingPaymentEvidence:number;outstanding:number}|null;receiptTotals:{payable:number;linkedPaid:number|null;linkedReturnCredit:number;remaining:number|null}|null;entries:Entry[];page:number;hasNext:boolean};
const money=(x:number|null)=>x==null?'Chưa đủ chứng từ':x.toLocaleString('vi-VN')+' ₫';
const name={PURCHASE_RECEIPT_PAYMENT:'Thanh toán gắn phiếu nhập',SUPPLIER_PAYMENT:'Trả công nợ chung',PURCHASE_RETURN_REFUND:'Hoàn tiền trả hàng nhập'};
const status:Record<string,string>={SUCCESS:'Thành công',REVERSED:'Đã đảo',COMPLETED:'Hoàn tất',DRAFT:'Nháp',CANCELLED:'Đã hủy'};
export function ProcurementTracePanel({token,kind,id}:{token:string|null;kind:Kind;id:number}) {
  const {theme}=useTheme();const {open}=useCashDocumentLinks();
  const [expanded,setExpanded]=useState(false),[page,setPage]=useState(1),[revision,retry]=useState(0);
  const [data,setData]=useState<Data|null>(null),[error,setError]=useState('');
  useEffect(()=>{let alive=true;setData(null);setError('');if(!expanded||!token)return;
    fetch(getApiBaseUrl()+'/api/inventory/cash-trace/'+kind+'/'+id+'?page='+page,{headers:{Authorization:'Bearer '+token}})
      .then(async res=>{if(!res.ok)throw Error('Không tải được truy vết quỹ ('+res.status+').');return (await res.json()).data as Data;})
      .then(result=>{if(alive)setData(result);}).catch(e=>{if(alive)setError(e.message);});
    return ()=>{alive=false;};},[expanded,token,id,kind,revision,page]);
  const txt=(v:string)=><Text style={{color:theme.textPrimary,flexShrink:1}}>{v}</Text>;
  return <Surface level="sunken" style={{padding:12,gap:8,minWidth:0}}>
    <Button variant="secondary" label={expanded?'Ẩn chứng từ sổ quỹ':'Xem chứng từ sổ quỹ'} onPress={()=>setExpanded(v=>!v)} />
    {expanded&&(error?<><InlineAlert message={error}/><Button variant="quiet" label="Tải lại liên kết" onPress={()=>retry(v=>v+1)} /></>:!data?txt('Đang tìm chứng từ…'):<>
      {kind!=='supplier'&&data.supplier&&<Button variant="quiet" label={'Xem nhà cung cấp '+data.supplier.code} onPress={()=>open('supplier',data.supplier!.id)}/>}
      {data.supplierTotals&&<>
        {txt('Tổng phải trả từ phiếu nhập: '+money(data.supplierTotals.receiptPayable))}
        {txt('Đã trả gắn phiếu nhập: '+money(data.supplierTotals.paidOnReceipt))}
        {txt('Đã trả công nợ chung: '+money(data.supplierTotals.paidUnallocated))}
        {txt('Giá trị hàng đã trả: '+money(data.supplierTotals.returnsPayable))}
        {txt('Tiền đã nhận lại từ nhà cung cấp: '+money(data.supplierTotals.supplierRefunds))}
        {txt('Công nợ NCC còn lại: '+money(data.supplierTotals.outstanding))}
        {data.supplierTotals.missingPaymentEvidence>0&&<InlineAlert tone="warning" message={data.supplierTotals.missingPaymentEvidence+' phiếu nhập ghi đã trả nhưng thiếu giao dịch thanh toán. Cần đối chiếu trước khi trả tiếp.'} />}
      </>}
      {data.receiptTotals&&<>
        {txt('Cần trả theo phiếu: '+money(data.receiptTotals.payable))}
        {txt('Đã trả gắn trực tiếp phiếu: '+money(data.receiptTotals.linkedPaid))}
        {txt('Hàng trả đã đối trừ, sau tiền NCC hoàn: '+money(data.receiptTotals.linkedReturnCredit))}
        {txt((data.receiptTotals.remaining!==null&&data.receiptTotals.remaining<0?'Số dư có của phiếu: ':'Còn theo phiếu: ')+money(data.receiptTotals.remaining===null?null:Math.abs(data.receiptTotals.remaining)))}
        {txt('Không phân bổ khoản trả công nợ chung vào phiếu này.')}
      </>}
      {!data.entries.length&&txt('Chưa có giao dịch nguồn gắn với chứng từ này.')}
      {data.entries.map(e=><View key={e.kind+':'+e.sourceId} style={{gap:5}}>
        {txt(name[e.kind]+' #'+e.sourceId+' · '+money(e.amount)+' · '+(status[e.status]??e.status))}
        {e.kind==='SUPPLIER_PAYMENT'&&txt('Không phân bổ cho một phiếu nhập cụ thể.')}
        {e.voucher?<Button variant="secondary" label={'Xem phiếu '+e.voucher.code} onPress={()=>open('voucher',e.voucher!.id)}/>:txt('Chưa có phiếu quỹ liên kết đã xác minh.')}
        {e.reversal&&<Button variant="secondary" label={'Xem phiếu đảo '+e.reversal.code} onPress={()=>open('voucher',e.reversal!.id)}/>}
        {kind!=='receipt'&&e.receiptId!=null&&<Button variant="quiet" label={'Xem phiếu nhập #'+e.receiptId} onPress={()=>open('purchaseReceipt',e.receiptId!)}/>}
        {kind!=='return'&&e.returnId!=null&&<Button variant="quiet" label={'Xem phiếu trả NCC #'+e.returnId} onPress={()=>open('purchaseReturn',e.returnId!)}/>}
      </View>)}
      {(page>1||data.hasNext)&&<View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}><Button variant="quiet" label="Trang chứng từ trước" disabled={page<=1} onPress={()=>setPage(v=>v-1)}/>{txt('Trang '+page)}<Button variant="quiet" label="Trang chứng từ sau" disabled={!data.hasNext} onPress={()=>setPage(v=>v+1)}/></View>}
    </>)}
  </Surface>;
}
