import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { parsePayrollRouteId } from './employee-payroll.schemas';
export const payrollTraceRouter = Router();
// The parent router is ADMIN-only. Do not expose salary through the sales trace.
payrollTraceRouter.get('/from-voucher/:voucherId', async (req,res,next) => {
  try {
    const voucherId=parsePayrollRouteId(req.params.voucherId, 'Mã phiếu quỹ không hợp lệ');
    const fields={sourceType:true,sourceKey:true,sourceTransactionId:true} as const;
    const data=await prisma.$transaction(async tx => {
      const v=await tx.cashVoucher.findUnique({where:{id:voucherId},select:{...fields,reversalOf:{select:fields}}});
      const original=v?.sourceType==='REVERSAL' ? v.reversalOf : v;
      if(original?.sourceType!=='PAYROLL_PAYMENT' || !original.sourceTransactionId || original.sourceKey!=='PAYROLL_PAYMENT:'+original.sourceTransactionId) return null;
      const p=await tx.employeePayrollPayment.findUnique({where:{id:original.sourceTransactionId},select:{id:true,payrollLineId:true,payrollBatchId:true,payrollLine:{select:{payrollBatchId:true}}}});
      if(!p || p.payrollLine.payrollBatchId!==p.payrollBatchId) return null;
      return {batchId:p.payrollBatchId,lineId:p.payrollLineId,paymentId:p.id};
    });
    res.json({data});
  } catch(e) {next(e);}
});
