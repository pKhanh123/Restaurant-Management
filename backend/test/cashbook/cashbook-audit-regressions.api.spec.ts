import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { prismaTest as db, truncateAllTables, validateTestEnvironment } from '../helpers/database';
import { CashbookPostingService } from '../../src/modules/cashbook/cashbook-posting.service';

describe('cashbook audit regressions',()=>{
  let admin:string;let cashierId:number;let accountId:number;let categoryId:number;
  beforeEach(async()=>{
    validateTestEnvironment();await truncateAllTables();
    const user=await db.user.create({data:{username:'ledger-audit-admin',name:'QA fixture',role:'ADMIN',passwordHash:'test-only'}});
    const cashier=await db.user.create({data:{username:'ledger-audit-cashier',name:'QA cashier',role:'CASHIER',passwordHash:'test-only'}});cashierId=cashier.id;
    admin='Bearer '+jwt.sign({sub:String(user.id),sessionVersion:user.sessionVersion},env.JWT_SECRET,{issuer:env.JWT_ISSUER,audience:env.JWT_AUDIENCE,expiresIn:'1h'});
    const openedAt=new Date(Date.now()-86400000);
    await db.cashbookSetting.update({where:{id:1},data:{activatedAt:openedAt}});
    accountId=(await db.financialAccount.create({data:{code:'AUDIT-CASH',name:'QA cash',type:'CASH',openingAt:openedAt,openingBalance:1000000}})).id;
    categoryId=(await db.cashFlowCategory.create({data:{code:'AUDIT-OTHER',name:'QA other',direction:'RECEIPT',isSystem:false}})).id;
  });
  it.each(['csv','xlsx'])('exports %s through the authenticated route with its real format/filter query',async format=>{
    const result=await request(app).get(`/api/cashbook/export?format=${format}&accountIds=${accountId}`).set('Authorization',admin);
    expect(result.status,result.text).toBe(200);expect(result.headers['content-disposition']).toContain(`so-quy.${format}`);
    expect((await request(app).get('/api/cashbook/export?format=pdf').set('Authorization',admin)).status).toBe(400);
    expect((await request(app).get('/api/cashbook/export?format=csv&unknown=1').set('Authorization',admin)).status).toBe(400);
  });
  it('accepts server-timed cashier posting after real processing delay without a backdate reason',async()=>{
    const admittedAt=new Date();await new Promise(resolve=>setTimeout(resolve,20));
    const saved=await db.$transaction(tx=>CashbookPostingService.post(tx,{
      sourceType:'MANUAL',direction:'RECEIPT',amount:100,accountId,categoryId,clientRequestId:'cashier-time-qa',
      occurredAt:admittedAt,occurrenceTimeWasRequested:false,paymentMethod:'CASH'
    },{id:cashierId,role:'CASHIER'}));
    expect(saved?.amount).toBe(100);expect(saved!.occurredAt.getTime()).toBeGreaterThanOrEqual(admittedAt.getTime());
  });
  it('applies editable fields together with default selection and rejects an inactive default request',async()=>{
    const other=await db.financialAccount.create({data:{code:'AUDIT-BANK',name:'Before',type:'BANK'}});
    const changed=await request(app).patch(`/api/cashbook/accounts/${other.id}`).set('Authorization',admin).send({name:'After',bankName:'Fixture bank',isDefault:true});
    expect(changed.status).toBe(200);expect(changed.body.data).toMatchObject({name:'After',bankName:'Fixture bank',isDefault:true,isActive:true});
    const invalid=await request(app).patch(`/api/cashbook/accounts/${other.id}`).set('Authorization',admin).send({isDefault:true,isActive:false});
    expect(invalid.status).toBe(400);
  });
  it('returns coherent rows, subtotals and balances while receipts are being posted',async()=>{
    const writer=async()=>{for(let index=0;index<18;index++){
      const posted=await request(app).post('/api/cashbook/vouchers').set('Authorization',admin).set('Idempotency-Key',`snapshot-qa-${index}`).send({
        direction:'RECEIPT',amount:100,accountId,categoryId,paymentMethod:'CASH',occurredAt:new Date().toISOString(),reason:'QA explicit sample'
      });expect(posted.status,posted.text).toBe(201);
    }};
    const reader=async()=>{for(let index=0;index<18;index++){
      const result=await request(app).get(`/api/cashbook?accountIds=${accountId}&pageSize=100`).set('Authorization',admin);
      expect(result.status).toBe(200);const ledger=result.body.data;
      expect(ledger.items.length).toBe(ledger.filteredSummary.rowCount);
      expect(ledger.filteredSummary.totalReceipts).toBe(ledger.items.length*100);
      expect(ledger.balanceSummary.closingBalance).toBe(1000000+ledger.filteredSummary.totalReceipts);
    }};
    await Promise.all([writer(),reader()]);
  });
});
