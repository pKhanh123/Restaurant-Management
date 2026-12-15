const path=require('node:path'); const assert=require('node:assert/strict'); const {randomUUID}=require('node:crypto');
const dist=path.resolve(__dirname,'../../backend/dist/src');
const u=new URL(process.env.DATABASE_URL);
assert.equal(u.hostname,'127.0.0.1'); assert.equal(u.pathname,'/crispy_bite_dot_reports_manual_test');
const {prisma}=require(path.join(dist,'config/prisma.js'));
const {OrdersService}=require(path.join(dist,'modules/orders/orders.service.js'));
const {setAccountLock}=require(path.join(dist,'modules/auth/account-lock.service.js'));
async function main(){
  const pick=async username=>prisma.user.findUniqueOrThrow({where:{username},select:{id:true,name:true,username:true,role:true,lockedAt:true}});
  const [admin,cashier,kitchen]=await Promise.all(['admin','cashier','kitchen'].map(pick));
  if(await prisma.menuItem.findUnique({where:{sku:'DEMO-REPORT-TASTING'}})) throw Error('Report fixture already exists');
  assert.ok(!cashier.lockedAt);
  const cat=await prisma.category.create({data:{name:'Món mẫu kiểm tra báo cáo'},select:{id:true}});
  const item=await prisma.menuItem.create({data:{categoryId:cat.id,sku:'DEMO-REPORT-TASTING',name:'Gà sốt tỏi (món mẫu báo cáo)',basePrice:20000,trackStock:false}});
  const {order}=await OrdersService.createOrder({orderType:'TAKE_AWAY',idempotencyKey:randomUUID(),items:[{menuItemId:item.id,quantity:5,selectedModifiers:[]}]},cashier.id);
  await OrdersService.cancelOrderItem(order.id,order.items[0].id,{quantity:2,reason:'Khách giảm từ 5 xuống 3 phần (dữ liệu mẫu)',requestId:randomUUID()},cashier.id);
  await OrdersService.payOrder(order.id,{paymentMethod:'CASH'},cashier.id,cashier.name,'CASHIER');
  for(const status of ['PREPARING','READY','COMPLETED']) await OrdersService.updateOrderStatus(order.id,status,kitchen.id);
  await setAccountLock(admin,cashier.id,true);
  await setAccountLock(admin,cashier.id,false);
  const snap=await prisma.order.findUniqueOrThrow({where:{id:order.id},select:{code:true,finalAmount:true,status:true}});
  process.stdout.write(JSON.stringify({order:snap.code,amountVnd:Number(snap.finalAmount),status:snap.status,sku:item.sku,qtyServed:3,qtyCancelled:2}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>prisma.$disconnect());
