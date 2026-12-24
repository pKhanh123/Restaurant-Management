import { Prisma, type CashVoucherSourceType } from '@prisma/client';
import { calculateSupplierOutstanding } from './supplier-payment.domain';
import { ApiError } from '../../lib/api-error';

type Db = Prisma.TransactionClient;
export const procurementTypes=['PURCHASE_RECEIPT_PAYMENT','SUPPLIER_PAYMENT','PURCHASE_RETURN_REFUND'] as const;
type Type=typeof procurementTypes[number];
export const isProcurementType=(type:string):type is Type=>procurementTypes.some(t=>t===type);
type VoucherKey={sourceType:string;sourceKey:string;sourceTransactionId:number|null};
export type ProcurementDocument={id:number;code:string};
export type ProcurementSource={supplier:ProcurementDocument|null;purchaseReceipt:ProcurementDocument|null;purchaseReturn:ProcurementDocument|null;paymentId:number|null};

function keyId(v:VoucherKey):number|null {
  if(!isProcurementType(v.sourceType))return null;
  const suffix=v.sourceKey.slice(v.sourceType.length+1);
  const id=Number(suffix);
  return v.sourceKey===v.sourceType+':'+id && /^[1-9][0-9]*$/.test(suffix) && Number.isInteger(id) && id<=2147483647 &&
    (v.sourceTransactionId===null || v.sourceTransactionId===id) ? id:null;
}
export async function procurementSource(tx:Db,v:VoucherKey):Promise<ProcurementSource|null>{
  const id=keyId(v); if(id===null)return null;
  const supplier={select:{id:true,code:true}} as const;
  if(v.sourceType==='PURCHASE_RETURN_REFUND'){
    const ret=await tx.purchaseReturn.findUnique({where:{id},select:{id:true,returnCode:true,supplierId:true,supplier,sourceReceipt:{select:{id:true,receiptCode:true,supplierId:true}}}});
    if(!ret || (ret.sourceReceipt && ret.sourceReceipt.supplierId!==ret.supplierId))return null;
    return {supplier:ret.supplier,purchaseReceipt:ret.sourceReceipt?{id:ret.sourceReceipt.id,code:ret.sourceReceipt.receiptCode}:null,purchaseReturn:{id:ret.id,code:ret.returnCode},paymentId:null};
  }
  const p=await tx.supplierPayment.findUnique({where:{id},select:{id:true,supplierId:true,supplier,purchaseReceipt:{select:{id:true,receiptCode:true,supplierId:true}}}});
  if(!p || (v.sourceType==='PURCHASE_RECEIPT_PAYMENT')!==!!p.purchaseReceipt || (p.purchaseReceipt && p.purchaseReceipt.supplierId!==p.supplierId))return null;
  return {supplier:p.supplier,purchaseReceipt:p.purchaseReceipt?{id:p.purchaseReceipt.id,code:p.purchaseReceipt.receiptCode}:null,purchaseReturn:null,paymentId:p.id};
}

type Row={kind:Type;sourceId:number;code:string|null;amount:number;status:string;occurredAt:Date;receiptId:number|null;returnId:number|null};
const links={id:true,code:true,direction:true,amount:true,status:true,occurredAt:true} as const;
export async function procurementTrace(tx:Db,kind:'supplier'|'receipt'|'return',id:number,page:number){
  const size=20,offset=(page-1)*size;
  const supplier={select:{id:true,code:true}} as const;
  const receipt=kind==='receipt'?await tx.purchaseReceipt.findUnique({where:{id},select:{id:true,receiptCode:true,status:true,supplierId:true,supplier,subtotalAmount:true,discountAmount:true,paidAmount:true}}):null;
  const ret=kind==='return'?await tx.purchaseReturn.findUnique({where:{id},select:{id:true,returnCode:true,supplierId:true,supplier}}):null;
  const vendor=kind==='supplier'?await tx.supplier.findUnique({where:{id},select:{id:true,code:true}}):(receipt?.supplier??ret?.supplier??null);
  if((kind==='receipt'&&!receipt)||(kind==='return'&&!ret)||(kind==='supplier'&&!vendor))throw ApiError.notFound('Không tìm thấy chứng từ hoặc nhà cung cấp.');
  const retFilter:Prisma.PurchaseReturnWhereInput=kind==='return'?{id}:kind==='supplier'?{supplierId:id}:{sourceReceiptId:id,supplierId:receipt!.supplierId};
  const [ps,rs]=await Promise.all([
    kind==='return'?[]:tx.supplierPayment.findMany({where:kind==='supplier'?{supplierId:id}:{purchaseReceiptId:id,supplierId:receipt!.supplierId??-1},select:{id:true,amount:true,status:true,paidAt:true,purchaseReceiptId:true,purchaseReceipt:{select:{id:true,receiptCode:true}}},orderBy:{id:'desc'},skip:offset,take:size+1}),
    tx.purchaseReturn.findMany({where:retFilter,select:{id:true,returnCode:true,refundAmount:true,returnedAt:true,completedAt:true,status:true,sourceReceiptId:true,sourceReceipt:{select:{supplierId:true}},supplierId:true},orderBy:{id:'desc'},skip:offset,take:size+1})
  ]);
  const rows:Row[]=[
    ...ps.slice(0,size).map(p=>({kind:(p.purchaseReceiptId?'PURCHASE_RECEIPT_PAYMENT':'SUPPLIER_PAYMENT') as Type,sourceId:p.id,code:p.purchaseReceipt?.receiptCode??null,amount:p.amount,status:p.status,occurredAt:p.paidAt,receiptId:p.purchaseReceiptId,returnId:null})),
    ...rs.slice(0,size).map(r=>({kind:'PURCHASE_RETURN_REFUND' as const,sourceId:r.id,code:r.returnCode,amount:r.refundAmount,status:r.status,occurredAt:r.completedAt??r.returnedAt,receiptId:r.sourceReceipt?.supplierId===r.supplierId?r.sourceReceiptId:null,returnId:r.id}))
  ];
  const conditions=rows.map(row=>({OR:[{sourceKey:row.kind+':'+row.sourceId},{sourceType:row.kind as CashVoucherSourceType,sourceTransactionId:row.sourceId}]}));
  const vouchers=conditions.length?await tx.cashVoucher.findMany({where:{OR:conditions},select:{...links,sourceType:true,sourceTransactionId:true,sourceKey:true,reversal:{select:{...links,sourceType:true,sourceKey:true,reversalOfId:true}}}}):[];
  const entries=rows.map(row=>{
    const expected=row.kind+':'+row.sourceId;
    const claims=vouchers.filter(v=>v.sourceKey===expected || (v.sourceType===row.kind && v.sourceTransactionId===row.sourceId));
    const v=claims.length===1 && claims[0].sourceType===row.kind && keyId(claims[0])===row.sourceId?claims[0]:null;
    const rev=v?.reversal;
    const clean=(a:{id:number;code:string;amount:number;direction:string;status:string;occurredAt:Date})=>({id:a.id,code:a.code,amount:a.amount,direction:a.direction,status:a.status,occurredAt:a.occurredAt});
    return {...row,voucher:v?clean(v):null,reversal:rev&&rev.sourceType==='REVERSAL'&&rev.reversalOfId===v?.id&&rev.sourceKey==='REVERSAL:'+v.id?clean(rev):null};
  });
  let receiptTotals=null;
  if(receipt && receipt.status==='POSTED'){
    const [p,r] = await Promise.all([tx.supplierPayment.findUnique({where:{purchaseReceiptId:receipt.id},select:{amount:true,status:true,supplierId:true}}),tx.purchaseReturn.aggregate({where:{...retFilter,status:'COMPLETED'},_sum:{subtotalAmount:true,discountAmount:true,vatAmount:true,refundAmount:true}})]);
    const payable=receipt.subtotalAmount-receipt.discountAmount;
    const linkedPaid=p&&p.supplierId===receipt.supplierId&&p.amount===receipt.paidAmount?(p.status==='SUCCESS'?p.amount:0):!p&&receipt.paidAmount===0?0:null;
    const linkedReturnCredit=(r._sum.subtotalAmount??0)-(r._sum.discountAmount??0)+(r._sum.vatAmount??0)-(r._sum.refundAmount??0);
    receiptTotals={payable,linkedPaid,linkedReturnCredit,remaining:linkedPaid===null?null:payable-linkedPaid-linkedReturnCredit};
  }
  // Whole-supplier summary, independent of the paginated timeline. Use the
  // same debt policy as the write path; no allocation of general payments.
  let supplierTotals=null;
  if(kind==='supplier'){
    const [purchases,settlements,returned,missingPaymentEvidence]=await Promise.all([
      tx.purchaseReceipt.aggregate({where:{supplierId:id,status:'POSTED'},_sum:{subtotalAmount:true,discountAmount:true}}),
      tx.supplierPayment.groupBy({by:['purchaseReceiptId'],where:{supplierId:id,status:'SUCCESS'},_sum:{amount:true}}),
      tx.purchaseReturn.aggregate({where:{supplierId:id,status:'COMPLETED'},_sum:{subtotalAmount:true,discountAmount:true,vatAmount:true,refundAmount:true}}),
      tx.purchaseReceipt.count({where:{supplierId:id,status:'POSTED',paidAmount:{gt:0},supplierPayments:{none:{}}}})
    ]);
    const receiptPayable=(purchases._sum.subtotalAmount??0)-(purchases._sum.discountAmount??0);
    const paidOnReceipt=settlements.reduce((sum,r)=>sum+(r.purchaseReceiptId===null?0:r._sum.amount??0),0);
    const paidUnallocated=settlements.find(r=>r.purchaseReceiptId===null)?._sum.amount??0;
    const returnsPayable=(returned._sum.subtotalAmount??0)-(returned._sum.discountAmount??0)+(returned._sum.vatAmount??0);
    const supplierRefunds=returned._sum.refundAmount??0;
    const outstanding=calculateSupplierOutstanding({receiptsPayable:receiptPayable,successfulPayments:paidOnReceipt+paidUnallocated,returnsPayable,supplierRefunds});
    supplierTotals={receiptPayable,paidOnReceipt,paidUnallocated,returnsPayable,supplierRefunds,returnNetCredit:returnsPayable-supplierRefunds,missingPaymentEvidence,outstanding};
  }
  return {supplier:vendor,supplierTotals,receiptTotals,entries,page,hasNext:ps.length>size||rs.length>size};
}
