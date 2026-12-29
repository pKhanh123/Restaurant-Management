import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app';
import { prismaTest as db, truncateAllTables, validateTestEnvironment } from '../helpers/database';
import { planningDates, planningSourcesSchema, readOperationalPlan, savePlanningSources, type PlanningSources } from '../../src/modules/forecasting/planning-sources';

describe('verified operational planning source connection',()=>{
  const now=new Date('2026-12-29T03:00:00Z');
  let input:PlanningSources; let actor:{id:number;name:string}; let ingredientId:number;
  beforeAll(async()=>{
    validateTestEnvironment();await truncateAllTables();
    const user=await db.user.create({data:{username:'planning-admin',name:'Planning fixture',role:'ADMIN',passwordHash:'unused'}});actor=user;
    const category=await db.category.create({data:{name:'Planning fixture'}});
    const menu=await db.menuItem.create({data:{sku:'OPER-FIX',name:'Fixture dish',categoryId:category.id,basePrice:10000}});
    const ingredient=await db.ingredient.create({data:{sku:'OPER-ING',name:'Fixture ingredient',unit:'kg',currentStock:1,minThreshold:1,costPerUnit:1000}});ingredientId=ingredient.id;
    await db.menuItemIngredient.create({data:{menuItemId:menu.id,ingredientId,quantityRequired:0.5}});
    const dates=planningDates('2026-12-29');
    for(const day of dates.filter(day=>day<'2026-12-29')) await db.order.create({data:{code:`OPER-${day}`,orderType:'TAKE_AWAY',status:'COMPLETED',paymentStatus:'PAID',
      completedAt:new Date(`${day}T12:00:00+07:00`),paidAt:new Date(`${day}T12:00:00+07:00`),totalAmount:20000,vatAmount:1600,finalAmount:21600,
      items:{create:{menuItemId:menu.id,quantity:2,unitPrice:10000,subtotal:20000}}}});
    input={asOf:'2026-12-29',expectedRevision:0,menuItemIds:[menu.id],calendar:dates.map(date=>({date,open:true})),
      incoming:[{id:'PO-FIX-1',ingredientId,expected:2,alreadyReceived:0,eta:'2026-12-30',state:'in-transit'}],
      leadDaysByIngredient:{[ingredientId]:0},confirmationNote:'Isolated test fixture; not real operational evidence',confirmed:true};
  });
  afterAll(async()=>db.$disconnect());
  it('denies source writes to guests and rejects bad quantities/dates without calling purchasing',async()=>{
    expect((await request(app).put('/api/forecasting/planning-sources').send(input)).status).toBe(401);
    expect(planningSourcesSchema.safeParse({...input,incoming:[{...input.incoming[0],alreadyReceived:3}]}).success).toBe(false);
    expect(planningSourcesSchema.safeParse({...input,calendar:input.calendar.slice(1)}).success).toBe(false);
  });
  it('produces a plan from persisted verified inputs and net database sales without stock/receipt writes',async()=>{
    await savePlanningSources(planningSourcesSchema.parse(input),actor,now);
    const before=await db.purchaseReceipt.count();
    const plan=await readOperationalPlan(now);
    expect(plan.status).toBe('ready');expect(plan.items).toHaveLength(1);
    expect(plan.items[0]).toMatchObject({ingredientId,sevenDayDemand:7,suggestedQuantity:5,arrivingWithinHorizon:2});
    expect((await db.ingredient.findUniqueOrThrow({where:{id:ingredientId}})).currentStock).toBe(1);
    expect(await db.purchaseReceipt.count()).toBe(before);
    expect('provenance' in plan&&plan.provenance.performanceValidated).toBe(false);
    await expect(savePlanningSources(input,actor,now)).rejects.toMatchObject({statusCode:409});
  });
  it('expires confirmations next day and blocks contradictory closed-day claims',async()=>{
    expect((await readOperationalPlan(new Date('2026-12-30T03:00:00Z'))).status).toBe('blocked');
    const changed={...input,expectedRevision:1,calendar:input.calendar.map((day,index)=>({...day,open:index!==0}))};
    await savePlanningSources(changed,actor,now);
    expect((await readOperationalPlan(now)).status).toBe('blocked');
    await savePlanningSources({...input,expectedRevision:2,calendar:input.calendar.map(day=>({...day,open:false}))},actor,now);
    expect((await readOperationalPlan(now)).status).toBe('blocked');
  });
});
