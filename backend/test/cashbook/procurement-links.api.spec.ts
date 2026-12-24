import {afterAll,beforeEach,describe,expect,it} from 'vitest';
import request from 'supertest';
import {app} from '../../src/app';
import {prismaTest as db,truncateAllTables} from '../helpers/database';
import {bearer} from '../helpers/cash-trace-fixture';
describe('procurement ↔ cashbook source trace (no posting on reads)',()=>{
  beforeEach(truncateAllTables);
  afterAll(()=>db.$disconnect());
  async function load() {
    const admin=await db.user.create({data:{username:'source-admin',name:'Quản lý mẫu',role:'ADMIN',passwordHash:'fixture'}});
    const cashier=await db.user.create({data:{username:'source-cashier',name:'Thu ngân mẫu',role:'CASHIER',passwordHash:'fixture'}});
    const supplier=await db.supplier.create({data:{code:'NCC-LINK',name:'Nhà cung cấp mẫu'}});
    const receipt=await db.purchaseReceipt.create({data:{id:4101,receiptCode:'PN-LINK-01',supplierId:supplier.id,receivedAt:new Date(),status:'POSTED',subtotalAmount:100000,paidAmount:30000}});
    const ingredient=await db.ingredient.create({data:{sku:'P1-SUPPLIER-RICE',name:'Gạo mẫu',unit:'kg'}});
    const labels={ingredientId:ingredient.id,ingredientSku:ingredient.sku,ingredientName:ingredient.name,unit:ingredient.unit};
    const line=await db.purchaseReceiptLine.create({data:{...labels,purchaseReceiptId:receipt.id,quantity:5,unitCost:20000}});
    const pay=await db.supplierPayment.create({data:{id:9201,supplierId:supplier.id,purchaseReceiptId:receipt.id,amount:30000,paymentMethod:'CASH'}});
    const general=await db.supplierPayment.create({data:{id:9202,supplierId:supplier.id,amount:10000,paymentMethod:'CASH'}});
    const ret=await db.purchaseReturn.create({data:{id:5101,returnCode:'TN-LINK-01',supplierId:supplier.id,sourceReceiptId:receipt.id,status:'COMPLETED',subtotalAmount:20000,refundAmount:5000}});
    await db.purchaseReturnLine.create({data:{...labels,purchaseReturnId:ret.id,sourceReceiptLineId:line.id,quantity:1,purchaseUnitCost:20000,returnUnitPrice:20000,lineAmount:20000}});
    const from=new Date(Date.now()-86400000);
    const account=await db.financialAccount.update({where:{code:'CASH'},data:{openingAt:from,openingBalance:500000}});
    await db.cashbookSetting.update({where:{id:1},data:{activatedAt:from,activatedByUserId:admin.id}});
    const exp=await db.cashFlowCategory.findUniqueOrThrow({where:{code:'SUPPLIER_PAYMENT'}});
    const inc=await db.cashFlowCategory.findUniqueOrThrow({where:{code:'SUPPLIER_REFUND'}});

    const mk=(sourceType:'PURCHASE_RECEIPT_PAYMENT'|'SUPPLIER_PAYMENT'|'PURCHASE_RETURN_REFUND',id:number,amount:number)=>db.cashVoucher.create({data:{code:'QA-'+sourceType,sourceType,sourceKey:sourceType+':'+id,sourceTransactionId:id,sourceCode:'MÃ KỊCH BẢN KHÔNG DÙNG LÀM KHÓA',counterpartyId:supplier.id,counterpartyType:'SUPPLIER',amount,accountId:account.id,categoryId:(sourceType==='PURCHASE_RETURN_REFUND'?inc:exp).id,createdByUserId:admin.id,occurredAt:new Date(),direction:sourceType==='PURCHASE_RETURN_REFUND'?'RECEIPT':'PAYMENT'}});
    const linked=await mk('PURCHASE_RECEIPT_PAYMENT',pay.id,30000); const loose=await mk('SUPPLIER_PAYMENT',general.id,10000);const credit=await mk('PURCHASE_RETURN_REFUND',ret.id,5000);
    const get=(p:string,staff=admin)=>request(app).get(p).set('Authorization',bearer(staff));
    const rev=(id:number,staff=admin)=>get('/api/cashbook/vouchers/'+id+'/source',staff);
    return {get,rev,supplier,receipt,pay,general,ret,linked,loose,credit,cashier,admin,account};
  }
  it('matches the specific supplier payment or purchase return, and never allocates standalone settlement against a guessed receipt',async()=>{
    const f=await load();const before=await db.cashVoucher.count();
    expect((await f.rev(f.linked.id).expect(200)).body.data.procurement).toMatchObject({supplier:{id:f.supplier.id},purchaseReceipt:{id:f.receipt.id},purchaseReturn:null,paymentId:f.pay.id});
    expect((await f.rev(f.loose.id).expect(200)).body.data.procurement).toMatchObject({supplier:{id:f.supplier.id},purchaseReceipt:null,purchaseReturn:null,paymentId:f.general.id});
    expect((await f.rev(f.credit.id).expect(200)).body.data.procurement).toMatchObject({supplier:{id:f.supplier.id},purchaseReceipt:{id:f.receipt.id},purchaseReturn:{id:f.ret.id}});
    const data=(await f.get('/api/inventory/cash-trace/receipt/'+f.receipt.id).expect(200)).body.data;
    expect(data.entries.map((x:{voucher:{id:number}})=>x.voucher?.id).sort()).toEqual([f.linked.id,f.credit.id].sort());
    expect(data.receiptTotals).toMatchObject({payable:100000,linkedPaid:30000,linkedReturnCredit:15000,remaining:55000});
    expect((await f.get('/api/inventory/cash-trace/return/'+f.ret.id).expect(200)).body.data.entries[0].voucher.id).toBe(f.credit.id);
    expect((await f.get('/api/inventory/cash-trace/supplier/'+f.supplier.id).expect(200)).body.data.entries.map((e:{voucher:{id:number}})=>e.voucher?.id).sort()).toEqual([f.linked.id,f.loose.id,f.credit.id].sort());
    expect(await db.cashVoucher.count()).toBe(before);
  });
  it('does not expose admin supplier/stock sources to cashier, or trust missing, conflicting or manually typed IDs',async()=>{
    const f=await load();
    expect((await f.rev(f.linked.id,f.cashier).expect(200)).body.data.procurement).toBeUndefined();
    await f.get('/api/inventory/cash-trace/supplier/'+f.supplier.id,f.cashier).expect(403);
    await db.cashVoucher.update({where:{id:f.linked.id},data:{sourceTransactionId:7777}});
    expect((await f.rev(f.linked.id).expect(200)).body.data.procurement).toBeUndefined();
    expect((await f.get('/api/inventory/cash-trace/receipt/'+f.receipt.id).expect(200)).body.data.entries.find((e:{kind:string})=>e.kind==='PURCHASE_RECEIPT_PAYMENT').voucher).toBeNull();
  });
  it('takes reversal back to the original payment, recalculates linked debt, and leaves historical gaps unknown',async()=>{
    const f=await load();const original=f.linked;
    const inverse=await db.cashVoucher.create({data:{code:'QA-PC-DAO',sourceType:'REVERSAL',sourceKey:'REVERSAL:'+original.id,reversalOfId:original.id,amount:original.amount,accountId:original.accountId,categoryId:original.categoryId,createdByUserId:f.admin.id,direction:'RECEIPT',occurredAt:new Date()}});
    await db.supplierPayment.update({where:{id:f.pay.id},data:{status:'REVERSED',reversedAt:new Date()}});
    expect((await f.rev(inverse.id).expect(200)).body.data.procurement).toMatchObject({paymentId:f.pay.id,purchaseReceipt:{id:f.receipt.id}});
    const d=(await f.get('/api/inventory/cash-trace/receipt/'+f.receipt.id).expect(200)).body.data;
    expect(d.entries.find((e:{kind:string})=>e.kind==='PURCHASE_RECEIPT_PAYMENT')).toMatchObject({voucher:{id:original.id},reversal:{id:inverse.id}});
    expect(d.receiptTotals).toMatchObject({linkedPaid:0,linkedReturnCredit:15000,remaining:85000});
    const legacyVendor=await db.supplier.create({data:{code:'NCC-LEGACY',name:'Nhà cung cấp dữ liệu cũ'}});
    const h=await db.purchaseReceipt.create({data:{receiptCode:'PN-LEGACY-CUSTOM',supplierId:legacyVendor.id,status:'POSTED',receivedAt:new Date(),subtotalAmount:25000,paidAmount:5000}});
    expect((await f.get('/api/inventory/cash-trace/receipt/'+h.id).expect(200)).body.data.receiptTotals).toMatchObject({payable:25000,linkedPaid:null,remaining:null});
    expect((await f.get('/api/inventory/cash-trace/supplier/'+legacyVendor.id).expect(200)).body.data.supplierTotals.missingPaymentEvidence).toBe(1);
  });

  it('reconciles two real installments and one reversal at supplier level without allocating installments to receipt',async()=>{
    const f=await load();
    const supplierDoc='/api/inventory/cash-trace/supplier/'+f.supplier.id;
    const receiptDoc='/api/inventory/cash-trace/receipt/'+f.receipt.id;
    const pay=(amount:number,key:string)=>request(app).post('/api/inventory/suppliers/'+f.supplier.id+'/payments')
      .set('Authorization',bearer(f.admin)).set('Idempotency-Key',key).send({amount,paymentMethod:'CASH',financialAccountId:f.account.id});
    const start=(await f.get(supplierDoc).expect(200)).body.data.supplierTotals;
    expect(start).toMatchObject({receiptPayable:100000,paidOnReceipt:30000,paidUnallocated:10000,returnNetCredit:15000,outstanding:45000});
    const a=await pay(10000,'procurement-multiple-payment-01').expect(201);
    const b=await pay(15000,'procurement-multiple-payment-02').expect(201);
    const repeated=await pay(15000,'procurement-multiple-payment-02').expect(201);
    expect(repeated.body.data.id).toBe(b.body.data.id);
    expect((await f.get(supplierDoc).expect(200)).body.data.supplierTotals).toMatchObject({paidUnallocated:35000,outstanding:20000});
    const firstId=a.body.data.id;
    const cash=await db.cashVoucher.findUniqueOrThrow({where:{sourceKey:'SUPPLIER_PAYMENT:'+firstId}});
    expect((await f.rev(cash.id).expect(200)).body.data.procurement).toMatchObject({supplier:{id:f.supplier.id},purchaseReceipt:null});
    await request(app).post('/api/inventory/supplier-payments/'+firstId+'/reverse').set('Authorization',bearer(f.admin)).set('Idempotency-Key','procurement-multiple-reverse-01').send({reason:'Điều chỉnh khoản chi thử'}).expect(200);
    expect((await f.get(supplierDoc).expect(200)).body.data.supplierTotals).toMatchObject({paidUnallocated:25000,outstanding:30000});
    expect((await f.get(receiptDoc).expect(200)).body.data.receiptTotals).toMatchObject({remaining:55000});
    expect(await db.cashVoucher.count({where:{reversalOfId:cash.id}})).toBe(1);
  });

});