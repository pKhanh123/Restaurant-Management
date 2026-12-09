import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { currentBusinessDate } from '../reports/end-of-day/end-of-day.time';
import type { DailyDemand } from './backtest';

export type CompletedSale = {
  completedAt: Date;
  items: Array<{
    menuItemId: number;
    quantity: number;
    returnLines: Array<{ quantity: number; orderReturn: { status: string; completedAt: Date | null } }>;
  }>;
};

/** Dates must be independently verified as open/observed. No missing date is silently treated as zero sales. */
export function buildDailyDemandPanel(
  sales: CompletedSale[], verifiedDates: string[], menuItemIds: number[], asOf: Date,
): DailyDemand[] {
  if (!verifiedDates.length || !menuItemIds.length) throw new Error('Verified calendar and menu item list are required');
  const days = [...new Set(verifiedDates)].sort();
  if (days.length !== verifiedDates.length) throw new Error('Duplicate verified date');
  const itemIds = new Set(menuItemIds);
  if (itemIds.size !== menuItemIds.length) throw new Error('Duplicate menu item');
  const quantities = new Map<string, number>();
  for (const sale of sales) {
    if (sale.completedAt > asOf) continue;
    const date = currentBusinessDate(sale.completedAt);
    if (date < days[0] || date > days[days.length - 1]) continue;
    if (!days.includes(date)) throw new Error(`Sale on unverified date ${date}`);
    for (const item of sale.items) {
      if (!itemIds.has(item.menuItemId)) continue;
      const returned = item.returnLines
        .filter(line => line.orderReturn.status === 'COMPLETED' && line.orderReturn.completedAt && line.orderReturn.completedAt <= asOf)
        .reduce((sum, line) => sum + line.quantity, 0);
      const net = item.quantity - returned;
      if (net < 0) throw new Error(`Returns exceed sold quantity for item ${item.menuItemId}`);
      const key = `${date}:${item.menuItemId}`;
      quantities.set(key, (quantities.get(key) ?? 0) + net);
    }
  }
  return days.flatMap(date => menuItemIds.map(menuItemId => ({ date, menuItemId, quantity: quantities.get(`${date}:${menuItemId}`) ?? 0 })));
}

/** Fetches only completed orders and their returns; the caller supplies a verified calendar. */
export async function loadDailyDemandPanel(
  verifiedDates: string[], menuItemIds: number[], asOf: Date,
  client: Pick<PrismaClient, 'order'> = prisma,
): Promise<DailyDemand[]> {
  const sales = await client.order.findMany({
    where: { status: 'COMPLETED', completedAt: { lte: asOf } },
    select: {
      completedAt: true,
      items: { select: {
        menuItemId: true, quantity: true,
        returnLines: { select: { quantity: true, orderReturn: { select: { status: true, completedAt: true } } } },
      } },
    },
  });
  return buildDailyDemandPanel(sales.filter((sale): sale is typeof sale & { completedAt: Date } => sale.completedAt !== null), verifiedDates, menuItemIds, asOf);
}
