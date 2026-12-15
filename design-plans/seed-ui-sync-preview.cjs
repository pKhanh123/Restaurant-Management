const path=require('node:path');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');
const u=new URL(process.env.DATABASE_URL);
assert.equal(u.hostname,'127.0.0.1');assert.equal(u.pathname,'/crispy_bite_dot_ui_sync_manual_test');
const dist=path.resolve(__dirname,'../backend/dist/src');
const {prisma}=require(path.join(dist,'config/prisma.js'));
const {OrdersService}=require(path.join(dist,'modules/orders/orders.service.js'));
async function run(){
  if(await prisma.menuItem.findUnique({where:{sku:'UIA-MON-GA'}})){console.log('UI fixtures already present; no overwritten records.');return;}
  const [cashier,kitchen]=await Promise.all(['cashier','kitchen'].map(username=>prisma.user.findUniqueOrThrow({where:{username}})));
  const category=await prisma.category.create({data:{name:'Món mẫu bố cục A'},select:{id:true}});
  const ids=[];
  for(const [sku,name] of [['UIA-MON-GA','Gà sốt tỏi'],['UIA-KHOAI','Khoai chiên']]){
    const item=await prisma.menuItem.create({data:{sku,name,categoryId:category.id,basePrice:20000,trackStock:false}});ids.push(item.id);
  }
  const tables=[];
  for(const tableNumber of [51,52,53,54]){
    tables.push(await prisma.diningTable.create({data:{tableNumber,capacity:4,qrCodeToken:randomUUID()},select:{id:true,tableNumber:true}}));
  }
  for(let n=0;n<3;n++){
    const {order}=await OrdersService.createOrder({orderType:'DINE_IN',tableId:tables[n].id,idempotencyKey:randomUUID(),
      items:[{menuItemId:ids[0],quantity:2,selectedModifiers:[],note:'Ít cay'},{menuItemId:ids[1],quantity:1,selectedModifiers:[]}]},cashier.id);
    if(n===0) await OrdersService.payOrder(order.id,{paymentMethod:'CASH'},cashier.id,cashier.name,'CASHIER');
    if(n>0) await OrdersService.updateOrderStatus(order.id,'PREPARING',kitchen.id);
    if(n===2) await OrdersService.updateOrderStatus(order.id,'READY',kitchen.id);
  }
  console.log('Bếp: ba vé ở bàn 51–53. Quầy: bàn 54 sẵn sàng để thử.');
}
run().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>prisma.$disconnect());