/** Read-only inventory of sales data available for demand forecasting. */
import { prisma } from '../config/prisma';
import { currentBusinessDate } from '../modules/reports/end-of-day/end-of-day.time';

async function main() {
  await prisma.$connect();
  const [orders, completed, cancelled, syntheticOrders, items, returns, cancellations, first, last] = await Promise.all([
    prisma.order.count(),
    prisma.order.count({ where: { status: 'COMPLETED' } }),
    prisma.order.count({ where: { status: 'CANCELLED' } }),
    prisma.order.count({ where: { code: { startsWith: 'SYN-' } } }),
    prisma.orderItem.count(),
    prisma.orderReturnLine.count({ where: { orderReturn: { status: 'COMPLETED' } } }),
    prisma.orderItemCancellation.count(),
    prisma.order.findFirst({ where: { status: 'COMPLETED', completedAt: { not: null } }, orderBy: { completedAt: 'asc' }, select: { completedAt: true } }),
    prisma.order.findFirst({ where: { status: 'COMPLETED', completedAt: { not: null } }, orderBy: { completedAt: 'desc' }, select: { completedAt: true } }),
  ]);
  const byItem = await prisma.orderItem.groupBy({
    by: ['menuItemId'],
    where: { order: { status: 'COMPLETED', completedAt: { not: null } } },
    _count: { _all: true },
  });
  const salesDates = await prisma.order.findMany({
    where: { status: 'COMPLETED', completedAt: { not: null } },
    select: { completedAt: true },
  });
  const days = new Set(salesDates.map(order => currentBusinessDate(order.completedAt!)));
  const result = {
    source: syntheticOrders === orders && orders > 0 ? 'synthetic_demo_database' : syntheticOrders > 0 ? 'mixed_database' : 'local_database',
    timezone: 'Asia/Ho_Chi_Minh', syntheticOrders,
    orders, completedOrders: completed, cancelledOrders: cancelled,
    orderItems: items, completedReturnLines: returns, cancellationEvents: cancellations,
    completedOrdersMissingCompletedAt: await prisma.order.count({ where: { status: 'COMPLETED', completedAt: null } }),
    firstCompletedDate: first?.completedAt ? currentBusinessDate(first.completedAt) : null,
    lastCompletedDate: last?.completedAt ? currentBusinessDate(last.completedAt) : null,
    observedSalesDays: days.size,
    menuItemsWithCompletedSales: byItem.length,
    hasAtLeastEightWeeksOfObservedSalesDays: days.size >= 56,
    note: 'Observed days are days with a completed order, not verified open days. This audit does not certify data as non-seed or suitable for ML.',
  };
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => {
  console.error(`Forecast audit failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
