import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../src/app';
import { OrdersService } from '../../src/modules/orders/orders.service';
import { SalesReturnService } from '../../src/modules/orders/sales-return.service';
import { AccountsService } from '../../src/modules/auth/accounts.service';
import { prismaTest as db, truncateAllTables, validateTestEnvironment } from '../helpers/database';
import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env';

const tokenFor = (user: { id: number; sessionVersion: number }) => jwt.sign({ sub: String(user.id), sessionVersion: user.sessionVersion }, env.JWT_SECRET,
  { algorithm: 'HS256', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE, expiresIn: '1h' });

describe('operational consistency fixes', () => {
  let admin: { id: number; name: string; role: 'ADMIN' }; let menuId: number; let ingredientId: number;
  beforeAll(async () => {
    validateTestEnvironment(); await truncateAllTables();
    const user = await db.user.create({ data: { username: 'consistency-admin', name: 'Consistency Admin', role: 'ADMIN', passwordHash: await bcrypt.hash('FixturePassword123!', 4) } });
    admin = { id: user.id, name: user.name, role: 'ADMIN' };
    const category = await db.category.create({ data: { name: 'Consistency fixture' } });
    const ingredient = await db.ingredient.create({ data: { sku: 'CONS-ING', name: 'Flour', unit: 'kg', currentStock: 1, costPerUnit: 1000 } });
    ingredientId = ingredient.id;
    const menu = await db.menuItem.create({ data: { sku: 'CONS-DISH', name: 'Dish', categoryId: category.id, basePrice: 10000 } }); menuId = menu.id;
    await db.menuItemIngredient.create({ data: { menuItemId: menuId, ingredientId, quantityRequired: 1 } });
  });
  afterAll(async () => db.$disconnect());
  const make = () => OrdersService.createOrder({ orderType: 'TAKE_AWAY', items: [{ menuItemId: menuId, quantity: 1, selectedModifiers: [] }] }, admin.id);

  it('serializes kitchen consumption across unpaid orders and does not debit again on payment', async () => {
    const a = await make(); const b = await make();
    for (const id of [a.order.id,b.order.id]) await OrdersService.authorizeReservationOrderPayLater(id, { reason: 'Fixture approved after service' }, admin.id, admin.name);
    const results = await Promise.allSettled([a,b].map(row => OrdersService.updateOrderStatus(row.order.id, 'PREPARING', admin.id)));
    expect(results.filter(row => row.status === 'fulfilled')).toHaveLength(1);
    const winner = results[0].status === 'fulfilled' ? a.order.id : b.order.id;
    expect((await db.ingredient.findUniqueOrThrow({ where: { id: ingredientId } })).currentStock).toBe(0);
    await OrdersService.payOrder(winner, { paymentMethod: 'CASH' }, admin.id, admin.name, 'ADMIN');
    expect(await db.inventoryTransaction.count({ where: { orderId: winner, type: 'AUTO_DEDUCT' } })).toBe(1);
    expect((await db.ingredient.findUniqueOrThrow({ where: { id: ingredientId } })).currentStock).toBe(0);
  });

  it('rejects invalid expiration windows before querying and keeps approved orders', async () => {
    for (const minutes of [-1,0,1.5,1441,NaN]) await expect(OrdersService.autoCancelExpiredOrders(minutes)).rejects.toMatchObject({ statusCode: 400 });
    const approved = await db.order.findFirstOrThrow({ where: { payLaterAuthorized: true, status: 'PENDING' } });
    await db.order.update({ where: { id: approved.id }, data: { createdAt: new Date(Date.now()-7200000) } });
    await OrdersService.autoCancelExpiredOrders();
    expect((await db.order.findUniqueOrThrow({ where: { id: approved.id } })).status).toBe('PENDING');
  });

  it('cancels a prepaid unserved invoice with one refund, stock reversal and idempotent replay', async () => {
    await db.ingredient.update({ where: { id: ingredientId }, data: { currentStock: 5 } });
    const activatedAt = new Date(Date.now()-60000);
    await db.cashbookSetting.update({ where: { id: 1 }, data: { activatedAt } });
    await db.financialAccount.updateMany({ data: { openingAt: activatedAt } });
    const created = await make(); await OrdersService.payOrder(created.order.id, { paymentMethod: 'CASH' }, admin.id, admin.name, 'ADMIN');
    const input = { orderId: created.order.id, cancelUnserved: true, inventoryDisposition: 'RESTOCK' as const,
      refundMethod: 'CASH' as const, note: 'Customer withdrew before preparation',
      lines: created.order.items.map((item: { id:number; quantity:number }) => ({ orderItemId: item.id, quantity: item.quantity })) };
    const first = await SalesReturnService.create(input, admin, 'consistency-refund-001');
    expect(first.refundedAmount).toBe(created.order.finalAmount);
    const replay = await SalesReturnService.create(input, admin, 'consistency-refund-001'); expect(replay.id).toBe(first.id);
    expect((await db.order.findUniqueOrThrow({ where: { id: created.order.id } })).status).toBe('CANCELLED');
    expect((await db.ingredient.findUniqueOrThrow({ where: { id: ingredientId } })).currentStock).toBe(5);
    expect(await db.cashVoucher.count({ where: { sourceType: 'SALES_RETURN_REFUND', sourceTransactionId: first.id } })).toBe(1);
    await expect(SalesReturnService.create({ ...input, note: 'Other reason' }, admin, 'consistency-refund-001')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('creates an account, changes permissions/password and rejects old sessions and privilege escalation', async () => {
    const created = await AccountsService.create({ username: 'consistency-staff', name: 'Staff', role: 'CASHIER', password: 'FixtureStaffPassword1!' }, admin);
    expect(created).not.toHaveProperty('passwordHash');
    const current = await db.user.findUniqueOrThrow({ where: { id: created.id } });
    const token = tokenFor(current);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(200);
    await AccountsService.update(created.id, { role: 'KITCHEN' }, admin);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
    await expect(AccountsService.update(admin.id, { role: 'ADMIN' }, { id: created.id, name: 'Staff', role: 'KITCHEN' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(AccountsService.update(created.id, { password: 'NewFixturePassword1!', currentPassword: 'wrong' }, { id: created.id, name: 'Staff', role: 'KITCHEN' })).rejects.toMatchObject({ statusCode: 401 });
    await AccountsService.update(created.id, { password: 'NewFixturePassword1!', currentPassword: 'FixtureStaffPassword1!' }, { id: created.id, name: 'Staff', role: 'KITCHEN' });
    const stored = await db.user.findUniqueOrThrow({ where: { id: created.id } }); expect(await bcrypt.compare('NewFixturePassword1!',stored.passwordHash)).toBe(true);
    expect(JSON.stringify(await db.auditLog.findMany({ where: { targetId: created.id, targetType: 'User' } }))).not.toContain('NewFixturePassword1!');
  });

  it('settles mixed kitchen lines using their original consumption and preserves waste evidence without double deduction', async()=>{
    await db.ingredient.update({where:{id:ingredientId},data:{currentStock:10}});
    await db.menuItem.update({where:{id:menuId},data:{trackStock:true,stockQuantity:10}});
    const first=await db.menuItem.findUniqueOrThrow({where:{id:menuId}});
    const second=await db.menuItem.create({data:{sku:'CONS-MIX',name:'Second dish',categoryId:first.categoryId,basePrice:5000,trackStock:true,stockQuantity:10}});
    await db.menuItemIngredient.create({data:{menuItemId:second.id,ingredientId,quantityRequired:0.5}});
    const order=await OrdersService.createOrder({orderType:'TAKE_AWAY',items:[{menuItemId:menuId,quantity:1,selectedModifiers:[]},{menuItemId:second.id,quantity:1,selectedModifiers:[]}]},admin.id);
    await OrdersService.authorizeReservationOrderPayLater(order.order.id,{reason:'Fixture customer pays after preparation'},admin.id,admin.name);
    await OrdersService.updateOrderStatus(order.order.id,'PREPARING',admin.id);
    const lines=await db.orderItem.findMany({where:{orderId:order.order.id},orderBy:{id:'asc'}});
    await OrdersService.voidOrder(order.order.id,{reason:'One dish reusable, one discarded',inventoryDispositions:[
      {orderItemId:lines[0].id,disposition:'RESTOCK'},{orderItemId:lines[1].id,disposition:'DISCARD'}]},admin.id);
    expect((await db.ingredient.findUniqueOrThrow({where:{id:ingredientId}})).currentStock).toBe(9.5);
    expect((await db.menuItem.findUniqueOrThrow({where:{id:menuId}})).stockQuantity).toBe(10);
    expect((await db.menuItem.findUniqueOrThrow({where:{id:second.id}})).stockQuantity).toBe(9);
    const events=await db.orderItemCancellation.findMany({where:{orderId:order.order.id},orderBy:{orderItemId:'asc'}});
    expect(events[0]).toMatchObject({inventoryEffect:'RESTORED',inventoryWasteId:null});
    expect(events[1].inventoryEffect).toBe('WASTE_RECORDED');
    const waste=await db.inventoryWaste.findUniqueOrThrow({where:{id:events[1].inventoryWasteId!},include:{lines:true}});
    expect(waste.totalValue).toBe(500);expect(waste.lines[0].quantity).toBe(0.5);
    expect(await db.inventoryTransaction.count({where:{orderId:order.order.id,type:'AUTO_DEDUCT'}})).toBe(2);
  });

  it('refunds delivery fees even when merchandise is free, and preserves invoice/refund reporting',async()=>{
    const category=await db.category.findFirstOrThrow();
    const free=await db.menuItem.create({data:{sku:'CONS-FREE',name:'Free fixture',basePrice:0,categoryId:category.id}});
    const partner=await db.deliveryPartner.create({data:{code:'CONS-SHIP',name:'Fixture carrier'}});
    const created=await OrdersService.createOrder({orderType:'DELIVERY',deliveryPartnerId:partner.id,deliveryAddress:'Fixture address only',deliveryFee:5000,
      items:[{menuItemId:free.id,quantity:1,selectedModifiers:[]}]},admin.id);
    await OrdersService.payOrder(created.order.id,{paymentMethod:'CASH'},admin.id,admin.name,'ADMIN');
    const lines=await db.orderItem.findMany({where:{orderId:created.order.id}});
    const result=await SalesReturnService.create({orderId:created.order.id,cancelUnserved:true,inventoryDisposition:'RESTOCK',refundMethod:'CASH',
      note:'Cancel before courier dispatch',lines:lines.map(line=>({orderItemId:line.id,quantity:line.quantity}))},admin,'consistency-delivery-refund');
    expect(result.refundedAmount).toBe(5000);expect(result.inventoryReversal?.status).toBe('CANCELLATION_SETTLED');
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const user=await db.user.findUniqueOrThrow({where:{id:admin.id}});
    const report=await request(app).get(`/api/reports/end-of-day?concern=SALES&date=${date}`).set('Authorization',`Bearer ${tokenFor(user)}`);
    expect(report.status).toBe(200);
    expect(report.body.data.rows.some((row:{orderId:number;recordType:string})=>row.orderId===created.order.id&&row.recordType==='INVOICE')).toBe(true);
    const daily=await request(app).get(`/api/reports/daily?date=${date}`).set('Authorization',`Bearer ${tokenFor(user)}`);
    expect(daily.status).toBe(200);expect(daily.body.data.report.totalRevenue).toBe(26600);
  });

  it('uses the real peer for login throttling despite changing forwarded headers', async () => {
    const statuses = [];
    for (let i=0;i<6;i++) statuses.push((await request(app).post('/api/auth/login').set('X-Forwarded-For', `192.0.2.${i}`).send({ username: 'nobody-here', password: 'wrong' })).status);
    expect(statuses.slice(0,5)).toEqual([401,401,401,401,401]); expect(statuses[5]).toBe(429);
  });
});
