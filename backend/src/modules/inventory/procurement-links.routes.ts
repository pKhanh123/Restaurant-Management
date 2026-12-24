import {Router} from 'express';
import {Prisma} from '@prisma/client';
import {ApiError} from '../../lib/api-error';
import {procurementTrace} from './procurement-links.service';
import {prisma} from '../../config/prisma';
export const procurementTraceRouter=Router();
procurementTraceRouter.get('/cash-trace/:kind/:id',async(req,res,next)=>{
  try{
    const {kind,id:raw}=req.params;const rawPage=req.query.page??'1';const id=Number(raw),page=Number(rawPage);
    if(!['supplier','receipt','return'].includes(kind)||! /^[1-9]\d*$/.test(raw)||id>2147483647||typeof rawPage!=='string'||! /^[1-9]\d*$/.test(rawPage)||page>100000)throw ApiError.badRequest('Loại, ID hoặc số trang không hợp lệ.');
    const data=await prisma.$transaction(tx=>procurementTrace(tx,kind as 'supplier'|'receipt'|'return',id,page),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
    res.json({data});
  }catch(error){next(error);}
});
