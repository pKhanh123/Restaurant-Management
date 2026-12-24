import {afterAll,beforeEach,describe,expect,it} from 'vitest';
import request from 'supertest';
import {app} from '../../src/app';
import {prismaTest as db,truncateAllTables} from '../helpers/database';
import {bearer} from '../helpers/cash-trace-fixture';
describe('immutable price/voucher snapshots',()=>{
  beforeEach(truncateAllTables);
  afterAll(()=>db.$disconnect());
  async function setup(){
    const staff=await db.user.create({data:{username:'price-fixture-admin',name:'QA prices',role:'ADMIN',passwordHash:'fixture'}});
    const category=await db.category.create({data:{name:'Nghiệm thu giá'}});
    const dish=await db.menuItem.create({data:{categoryId:category.id,sku:'PRICE-FIXTURE-GROUP',name:'Cơm giá nhóm',basePrice:60000}});
    const side=await db.menuItem.create({data:{categoryId:category.id,sku:'PRICE-FIXTURE-GENERAL',name:'Món giá chung',basePrice:18000}});
    const group=await db.customerGroup.create({data:{code:'PRICE-GROUP',name:'Khách thành viên'}});
    const customer=await db.customer.create({data:{code:'PRICE-CUSTOMER-GROUP',name:'Khách thử',groupId:group.id}});
    const general=await db.priceList.upsert({where:{code:'GENERAL'},create:{code:'GENERAL',name:'Giá chung đã lưu',scopeType:'GLOBAL',isDefault:true,isActive:true},update:{name:'Giá chung đã lưu',isDefault:true,isActive:true}});
    const special=await db.priceList.create({data:{code:'PRICE-CLUB',name:'Bảng thành viên',scopeType:'CUSTOMER_GROUP',scopeKey:String(group.id),isActive:true}});
    await db.priceListItem.createMany({data:[{priceListId:general.id,menuItemId:dish.id,salePrice:70000},{priceListId:special.id,menuItemId:dish.id,salePrice:85000},{priceListId:general.id,menuItemId:side.id,salePrice:15000}]});
    const choices=await db.modifierGroup.create({data:{menuItemId:dish.id,name:'Tùy chọn',minSelect:0,maxSelect:1,options:{create:{name:'Thêm trứng',priceDelta:5000}}},include:{options:true}});
    const voucher=await db.voucher.create({data:{code:'SAVE-TERMS',title:'Ưu đãi ban đầu',discountType:'PERCENTAGE',discountValue:20,minOrderValue:90000,maxDiscount:15000,usageLimit:8,startDate:new Date(Date.now()-3600000),endDate:new Date(Date.now()+3600000)}});
    const auth=bearer(staff);const get=(path:string)=>request(app).get(path).set('Authorization',auth);
    const post=(path:string,payload:object)=>request(app).post(path).set('Authorization',auth).send(payload);
    const addOn={modifierGroupId:choices.id,optionId:choices.options[0].id};
    const order=(items:Array<{menuItemId:number;quantity:number;selectedModifiers?:unknown[]}>)=>post('/api/orders',{orderType:'TAKE_AWAY',customerId:customer.id,voucherCode:voucher.code,items});
    return {auth,staff,order,post,get,dish,side,voucher,general,special,addOn,option:choices.options[0]};
  }
  it('stores the actual group/general prices, modifier delta, voucher terms and VAT; later config edits do not rewrite history',async()=>{
    const f=await setup();
    const insufficient=await f.order([{menuItemId:f.dish.id,quantity:1}]).expect(400);
    expect(insufficient.body.error.code).toBe('MIN_ORDER_VALUE_NOT_MET');
    const result=await f.order([{menuItemId:f.dish.id,quantity:1,selectedModifiers:[f.addOn]},{menuItemId:f.side.id,quantity:1}]).expect(201);
    const order=result.body.data.order;
    expect(order).not.toHaveProperty('pricingEvidence');
    expect(order).not.toHaveProperty('pricingSnapshot');
    const url='/api/orders/invoices/'+order.id;
    const before=(await f.get(url).expect(200)).body.data.invoice;
    const kitchen=await db.user.create({data:{username:'price-kitchen',name:'Bếp thử',role:'KITCHEN',passwordHash:'fixture'}});
    await request(app).get(url).set('Authorization',bearer(kitchen)).expect(403);
    await request(app).get(url).expect(401);
    expect(before).toMatchObject({totalGoods:105000,discountAmount:15000,vatAmount:7200,finalAmount:97200,pricingSnapshot:{
      version:1,vatPercent:8,promotion:{code:'SAVE-TERMS',title:'Ưu đãi ban đầu',discountValue:20,minOrderValue:90000,maxDiscount:15000},
      lines:[{menuItemId:f.dish.id,priceList:{id:f.special.id,name:'Bảng thành viên'},unitBase:85000,modifierDelta:5000,unitPrice:90000},{menuItemId:f.side.id,priceList:{id:f.general.id},unitBase:15000,unitPrice:15000}]
    }});
    await db.voucher.update({where:{id:f.voucher.id},data:{title:'Tên mới',discountValue:5,minOrderValue:120000}});
    await db.priceList.update({where:{id:f.special.id},data:{name:'Giá cập nhật'}});
    await db.priceListItem.update({where:{priceListId_menuItemId:{priceListId:f.special.id,menuItemId:f.dish.id}},data:{salePrice:100000}});
    await db.modifierOption.update({where:{id:f.option.id},data:{priceDelta:8000}});
    const after=(await f.get(url).expect(200)).body.data.invoice;
    expect(after.pricingSnapshot).toEqual(before.pricingSnapshot);
    expect(after).toMatchObject({discountAmount:15000,vatAmount:7200,finalAmount:97200});
    await f.post('/api/orders/'+order.id+'/pay',{paymentMethod:'CASH'}).expect(200);
    for(const status of ['PREPARING','READY','COMPLETED']){
      await request(app).patch('/api/orders/'+order.id+'/status').set('Authorization',f.auth).send({status}).expect(200);
    }
    const ret=await request(app).post('/api/orders/returns').set('Authorization',f.auth).set('Idempotency-Key','pricing-fixture-return').send({orderId:order.id,lines:[{orderItemId:after.items.find((x:{menuItemId:number})=>x.menuItemId===f.side.id).id,quantity:1}],refundMethod:'CASH'}).expect(201);
    expect(ret.body.data.refundedAmount).toBe(13886);
    expect((await f.get(url).expect(200)).body.data.invoice.pricingSnapshot).toEqual(before.pricingSnapshot);
  });
  it('rechecks removal and expiration at actual order creation and keeps historical voucher terms unknown',async()=>{
    const f=await setup();
    const onlyDish=[{menuItemId:f.dish.id,quantity:1}];
    expect((await f.order(onlyDish).expect(400)).body.error.code).toBe('MIN_ORDER_VALUE_NOT_MET');
    const legacy=await db.order.create({data:{code:'PRICE-LEGACY',orderType:'TAKE_AWAY',voucherCode:f.voucher.code,discountAmount:10000,totalAmount:90000,vatAmount:6400,finalAmount:86400}});
    expect((await f.get('/api/orders/invoices/'+legacy.id).expect(200)).body.data.invoice.pricingSnapshot).toBeNull();
    const preview=await f.post('/api/vouchers/validate',{code:f.voucher.code,orderAmount:100000}).expect(200);
    expect(preview.body.data.discountAmount).toBe(15000);
    await db.voucher.update({where:{id:f.voucher.id},data:{endDate:new Date(Date.now()-1000)}});
    expect((await f.order([...onlyDish,{menuItemId:f.side.id,quantity:1}]).expect(400)).body.error.code).toBe('VOUCHER_EXPIRED');
    expect((await db.voucher.findUniqueOrThrow({where:{id:f.voucher.id}})).usedCount).toBe(0);
    expect(await db.order.count()).toBe(1);
    expect(await db.orderPricingEvidence.count()).toBe(0);
  });
});
