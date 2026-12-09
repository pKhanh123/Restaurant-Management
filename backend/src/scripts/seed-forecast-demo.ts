/** Reproducible synthetic fixture. Never point this script at a real restaurant database. */
import { PrismaClient } from '@prisma/client';

const MARKER = 'SYNTHETIC_FORECAST_DEMO_v1';
const DB_NAME = 'crispy_bite_forecast_demo';
const url = process.env.DATABASE_URL;
if (!url || new URL(url).pathname !== `/${DB_NAME}`) throw new Error(`Refusing to seed anything except ${DB_NAME}`);
const prisma = new PrismaClient({ datasources: { db: { url } } });
let state = 20261207;
const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);

async function main() {
  await prisma.$connect();
  const [existingOrders, existingMenus, existingIngredients] = await Promise.all([
    prisma.order.count(), prisma.menuItem.count(), prisma.ingredient.count(),
  ]);
  if (existingOrders || existingMenus || existingIngredients) {
    const [completed, cancelled, returned, unrelated] = await Promise.all([
      prisma.order.count({ where: { status: 'COMPLETED' } }),
      prisma.order.count({ where: { status: 'CANCELLED' } }),
      prisma.orderReturn.count({ where: { status: 'COMPLETED' } }),
      prisma.order.count({ where: { code: { not: { startsWith: 'SYN-' } } } }),
    ]);
    if (existingOrders === 3365 && completed === 3344 && cancelled === 21 && returned === 14 &&
      existingMenus === 7 && existingIngredients === 7 && unrelated === 0) {
      console.log(JSON.stringify({ source: 'synthetic', database: DB_NAME, alreadySeeded: true,
        completedOrders: completed, cancelledOrders: cancelled, completedReturns: returned }));
      return;
    }
    throw new Error('Demo database is not empty or has incomplete synthetic data; refusing to mix or duplicate datasets');
  }
  const category = await prisma.category.create({ data: { name: 'Món demo dự báo' } });
  const ingredientNames = ['Gà', 'Bột', 'Dầu', 'Khoai', 'Bò', 'Rau', 'Sốt'];
  const ingredients = [];
  for (let i = 0; i < ingredientNames.length; i++) {
    ingredients.push(await prisma.ingredient.create({ data: {
      sku: `SYN-ING-${i + 1}`, name: `${ingredientNames[i]} (mô phỏng)`, unit: 'kg', currentStock: 5 + i,
      minThreshold: 2, costPerUnit: 10000 + i * 4000,
    } }));
  }
  const menuNames = ['Gà giòn', 'Gà cay', 'Burger bò', 'Khoai chiên', 'Cơm gà', 'Salad', 'Combo trưa'];
  const menus = [];
  for (let i = 0; i < menuNames.length; i++) {
    const menu = await prisma.menuItem.create({ data: {
      categoryId: category.id, sku: `SYN-MENU-${i + 1}`, name: `${menuNames[i]} (mô phỏng)`, basePrice: 35000 + i * 5000,
      menuItemIngredients: { create: [
        { ingredientId: ingredients[i].id, quantityRequired: 0.15 + i * 0.02 },
        { ingredientId: ingredients[(i + 1) % ingredients.length].id, quantityRequired: 0.05 },
      ] },
    } });
    menus.push(menu);
  }
  const first = Date.UTC(2026, 3, 21);
  let orderCount = 0;
  let cancelledCount = 0;
  let returnCount = 0;
  for (let day = 0; day < 224; day++) {
    const date = new Date(first + day * 86_400_000);
    const dayKey = date.toISOString().slice(0, 10).replace(/-/g, '');
    const weekday = date.getUTCDay();
    const busy = weekday === 0 || weekday === 6;
    const orderSlots = 12 + (busy ? 5 : 0) + Math.floor(day / 56);
    let firstOrder: { id: number; itemId: number; quantity: number; price: number } | null = null;
    for (let slot = 0; slot < orderSlots; slot++) {
      const menu = menus[slot < menus.length ? slot : Math.floor(random() * menus.length)];
      const quantity = 1 + Math.floor(random() * (busy ? 4 : 3));
      const amount = menu.basePrice * quantity;
      const completedAt = new Date(date.getTime() + (5 + Math.floor(random() * 9)) * 3_600_000);
      const order = await prisma.order.create({ data: {
        code: `SYN-${dayKey}-${String(slot + 1).padStart(3, '0')}`,
        orderType: 'TAKE_AWAY', status: 'COMPLETED', paymentMethod: 'CASH', paymentStatus: 'PAID',
        totalAmount: amount, vatAmount: 0, finalAmount: amount, paidAt: completedAt, completedAt,
        createdAt: completedAt, notes: MARKER,
        items: { create: { menuItemId: menu.id, quantity, unitPrice: menu.basePrice, subtotal: amount, createdAt: completedAt } },
      }, include: { items: { select: { id: true } } } });
      if (slot === 0) firstOrder = { id: order.id, itemId: order.items[0].id, quantity, price: menu.basePrice };
      orderCount++;
    }
    if (day % 11 === 0) {
      const menu = menus[day % menus.length];
      await prisma.order.create({ data: {
        code: `SYN-${dayKey}-CANCEL`, orderType: 'TAKE_AWAY', status: 'CANCELLED', paymentStatus: 'VOIDED',
        totalAmount: menu.basePrice, vatAmount: 0, finalAmount: menu.basePrice, cancelledAt: new Date(date.getTime() + 18 * 3_600_000),
        notes: MARKER, items: { create: { menuItemId: menu.id, quantity: 1, unitPrice: menu.basePrice, subtotal: menu.basePrice } },
      } });
      cancelledCount++;
    }
    if (day % 17 === 0 && firstOrder) {
      const returnedAt = new Date(date.getTime() + 36 * 3_600_000);
      await prisma.orderReturn.create({ data: {
        returnCode: `SYN-RETURN-${dayKey}`, orderId: firstOrder.id, status: 'COMPLETED',
        returnedAt, completedAt: returnedAt, totalRefundDue: firstOrder.price, refundedAmount: firstOrder.price,
        note: MARKER, lines: { create: { orderItemId: firstOrder.itemId, menuItemId: menus[0].id,
          menuItemSku: menus[0].sku, menuItemName: menus[0].name, quantity: 1,
          unitPrice: firstOrder.price, lineAmount: firstOrder.price } },
      } });
      returnCount++;
    }
  }
  console.log(JSON.stringify({ source: 'synthetic', marker: MARKER, database: DB_NAME, seed: 20261207,
    firstDate: '2026-04-21', days: 224, menuItems: menus.length, completedOrders: orderCount,
    cancelledOrders: cancelledCount, completedReturns: returnCount }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
