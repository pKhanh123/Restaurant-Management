import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { currentBusinessDate, isValidBusinessDate, resolveBusinessWindow } from '../reports/end-of-day/end-of-day.time';
import type { DailyDemand } from './backtest';

export type CompletedSale = {
  completedAt: Date;
  items: Array<{
    id?: number;
    orderId?: number;
    menuItemId: number;
    quantity: number;
    cancellations?: ReadonlyArray<{ id: number; sourceKey?: string; cancelledAt?: Date; orderStatusSnapshot?: string }>;
    returnLines: Array<{ quantity: number; orderReturn: { status: string; completedAt: Date | null } }>;
  }>;
};

export const itemCancellationProvenanceSelect = {
  where: { source: 'ITEM_CANCEL' },
  select: { id: true, sourceKey: true, cancelledAt: true, orderStatusSnapshot: true },
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function hasUnreconciledItemCancellation(item: CompletedSale['items'][number], completedAt: Date): boolean {
  return Boolean(item.cancellations?.some(event => {
    // The V1 producer commits the remaining OrderItem.quantity and audit row atomically, only while pending.
    const prefix = `ITEM_CANCEL_V1:${item.orderId}:${item.id}:`;
    return item.orderId === undefined || item.id === undefined ||
      event.orderStatusSnapshot !== 'PENDING' ||
      !event.cancelledAt || !Number.isFinite(event.cancelledAt.getTime()) || event.cancelledAt > completedAt ||
      !event.sourceKey?.startsWith(prefix) || !UUID.test(event.sourceKey.slice(prefix.length));
  }));
}

export class UnreconciledItemCancellationError extends Error {
  constructor(public readonly date: string, public readonly menuItemId: number) {
    super(`Cannot reconcile partial item cancellation for menu item ${menuItemId} on ${date}`);
    this.name = 'UnreconciledItemCancellationError';
  }
}

function validatePanelInput(verifiedDates: string[], menuItemIds: number[], asOf: Date) {
  if (!verifiedDates.length || !menuItemIds.length) throw new Error('Verified calendar and menu item list are required');
  if (!Number.isFinite(asOf.getTime())) throw new Error('Invalid snapshot time');
  if (!verifiedDates.every(isValidBusinessDate)) throw new Error('Invalid verified business date');
  const days = [...new Set(verifiedDates)].sort();
  if (days.length !== verifiedDates.length) throw new Error('Duplicate verified date');
  const itemIds = new Set(menuItemIds);
  if (itemIds.size !== menuItemIds.length) throw new Error('Duplicate menu item');
  // Business windows end at exclusive midnight; snapshots include the cutoff millisecond.
  const lastDay = days[days.length - 1];
  const { to } = resolveBusinessWindow(lastDay);
  if (to.getTime() - 1 > asOf.getTime()) throw new Error(`Unclosed business day ${lastDay}`);
  return { days, itemIds, to };
}

/** Dates must be independently verified as open/observed. No missing date is silently treated as zero sales. */
export function buildDailyDemandPanel(
  sales: CompletedSale[], verifiedDates: string[], menuItemIds: number[], asOf: Date,
): DailyDemand[] {
  return aggregateDailyDemand(sales, validatePanelInput(verifiedDates, menuItemIds, asOf), asOf);
}

function aggregateDailyDemand(
  sales: CompletedSale[], { days, itemIds }: ReturnType<typeof validatePanelInput>, asOf: Date,
): DailyDemand[] {
  const menuItemIds = [...itemIds];
  const quantities = new Map<string, number>();
  for (const sale of sales) {
    if (sale.completedAt > asOf) continue;
    const date = currentBusinessDate(sale.completedAt);
    if (date < days[0] || date > days[days.length - 1]) continue;
    if (!days.includes(date)) throw new Error(`Sale on unverified date ${date}`);
    for (const item of sale.items) {
      if (!itemIds.has(item.menuItemId)) continue;
      // Even a later event cannot be ignored: a mutable persisted quantity may already reflect it.
      if (hasUnreconciledItemCancellation(item, sale.completedAt)) throw new UnreconciledItemCancellationError(date, item.menuItemId);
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
  excludeSynthetic = false,
): Promise<DailyDemand[]> {
  const panel = validatePanelInput(verifiedDates, menuItemIds, asOf);
  const { from } = resolveBusinessWindow(panel.days[0]);
  const { to } = panel;
  // ORDER_VOID audit rows describe whole-order voids excluded by status; do not subtract them again.
  // Validated sale lines use persisted quantity, with completed returns as the separate adjustment.
  const sales = await client.order.findMany({
    where: { status: 'COMPLETED', completedAt: { gte: from, lt: to, lte: asOf },
      ...(excludeSynthetic ? { NOT: { code: { startsWith:'SYN-' } } } : {}) },
    select: {
      completedAt: true,
      items: { where: { menuItemId: { in: menuItemIds } }, select: {
        id: true, orderId: true, menuItemId: true, quantity: true, cancellations: itemCancellationProvenanceSelect,
        returnLines: {
          where: { orderReturn: { status: 'COMPLETED', completedAt: { lte: asOf } } },
          select: { quantity: true, orderReturn: { select: { status: true, completedAt: true } } },
        },
      } },
    },
  });
  return aggregateDailyDemand(sales.filter((sale): sale is typeof sale & { completedAt: Date } => sale.completedAt !== null), panel, asOf);
}
