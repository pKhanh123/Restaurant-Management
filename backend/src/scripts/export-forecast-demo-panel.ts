/** Export fold-specific synthetic sales snapshots for the isolated ML experiment. */
import { PrismaClient } from '@prisma/client';
import { buildDailyDemandPanel } from '../modules/forecasting/sales-panel';

const url = process.env.DATABASE_URL;
if (!url || new URL(url).pathname !== '/crispy_bite_forecast_demo') {
  throw new Error('Refusing to export outside the synthetic forecast demo database');
}
const prisma = new PrismaClient({ datasources: { db: { url } } });
const DAY_MS = 86_400_000;
const localDayEnd = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 17 * 3_600_000);

async function main() {
  const [menus, orders, totalOrders, unrelatedOrders] = await Promise.all([
    prisma.menuItem.findMany({ where: { sku: { startsWith: 'SYN-MENU-' } }, select: { id: true, sku: true, name: true }, orderBy: { sku: 'asc' } }),
    prisma.order.findMany({ where: { status: 'COMPLETED', code: { startsWith: 'SYN-' } }, select: {
      completedAt: true, items: { select: { menuItemId: true, quantity: true,
        returnLines: { select: { quantity: true, orderReturn: { select: { status: true, completedAt: true } } } },
      } },
    } }),
    prisma.order.count(),
    prisma.order.count({ where: { code: { not: { startsWith: 'SYN-' } } } }),
  ]);
  if (menus.length !== 7 || orders.length !== 3344 || totalOrders !== 3365 || unrelatedOrders !== 0 || orders.some(order => !order.completedAt)) {
    throw new Error('Synthetic demo fixture is incomplete or mixed with other orders');
  }
  const sales = orders.filter((order): order is typeof order & { completedAt: Date } => order.completedAt !== null);
  const dates = Array.from({ length: 224 }, (_, index) => new Date(Date.UTC(2026, 3, 21) + index * DAY_MS).toISOString().slice(0, 10));
  const ids = menus.map(menu => menu.id);
  const finalPanel = buildDailyDemandPanel(sales, dates, ids, localDayEnd(dates.at(-1)!));
  const testStart = dates.length - 56;
  const indices = [
    ...Array.from({ length: Math.floor((testStart - 28) / 7) }, (_, index) => 28 + index * 7),
    ...Array.from({ length: 8 }, (_, index) => testStart + index * 7),
  ];
  const snapshots = indices.map(index => {
    const origin = dates[index - 1];
    return { origin, rows: buildDailyDemandPanel(sales, dates.slice(0, index), ids, localDayEnd(origin)) };
  });
  console.log(JSON.stringify({ source: 'synthetic_demo_database', marker: 'SYNTHETIC_FORECAST_DEMO_v1',
    dates, dishes: menus, finalPanel, snapshots,
  }));
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
