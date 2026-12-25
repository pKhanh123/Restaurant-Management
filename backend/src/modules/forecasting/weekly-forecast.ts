import { PrismaClient } from '@prisma/client';
import { currentBusinessDate, resolveBusinessWindow } from '../reports/end-of-day/end-of-day.time';
import { buildDailyDemandPanel, hasUnreconciledItemCancellation, itemCancellationProvenanceSelect, type CompletedSale } from './sales-panel';

const MARKER = 'SYNTHETIC_FORECAST_DEMO_v1';
const HISTORY_THROUGH = '2026-11-30';
const MENU_SKUS = Array.from({ length: 7 }, (_, i) => `SYN-MENU-${i + 1}`);
const DAY_MS = 86_400_000;
const week = (first: string) => Array.from({ length: 7 }, (_, i) =>
  new Date(Date.parse(`${first}T00:00:00Z`) + i * DAY_MS).toISOString().slice(0, 10));
const history = week('2026-11-24');
export type HistoryDayStatus = 'observed-open' | 'closed' | 'missing';
const days = week('2026-12-01');

type Dish = { id: number; sku: string; name: string };
type Order = Omit<CompletedSale, 'completedAt'> & { code: string; completedAt: Date | null };

export type WeeklyForecast = {
  source: 'synthetic'; model: 'same-weekday'; modelVersion: 'synthetic-same-weekday-v1'; generatedAt: string; historyThrough: string;
  status: 'ready' | 'insufficient-data'; days: string[]; historyDayStatus: HistoryDayStatus[];
  items: Array<{ menuItemId: number; name: string; values: Array<number | null> }>;
  message?: string;
};

export function isSyntheticForecastDatabase(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'mysql:' && url.pathname === '/crispy_bite_forecast_demo' && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function emptyForecast(now: Date, message: string): WeeklyForecast {
  return { source: 'synthetic', model: 'same-weekday', modelVersion: 'synthetic-same-weekday-v1', generatedAt: now.toISOString(),
    historyThrough: HISTORY_THROUGH, status: 'insufficient-data', days: [...days], historyDayStatus: days.map(() => 'missing'), items: [], message };
}

const cutoff = new Date(resolveBusinessWindow(HISTORY_THROUGH).to.getTime() - 1);

export function buildWeeklyDemoForecast(menus: Dish[], orders: Order[], now: Date,
  calendar: Readonly<Partial<Record<string, 'closed'>>> = {},
): WeeklyForecast {
  const forecast = emptyForecast(now, 'Thiếu dữ liệu mô phỏng đã xác minh. Ô trống không có nghĩa là bán 0.');
  const menuBySku = new Map(menus.map(menu => [menu.sku, menu]));
  const dishes = MENU_SKUS.flatMap(sku => { const menu = menuBySku.get(sku); return menu ? [menu] : []; });
  const observed = new Map<string, Map<number, number>>();
  let hasUnreconciledCancellation = false;
  for (const [index, day] of history.entries()) {
    if (calendar[day] === 'closed') {
      forecast.historyDayStatus[index] = 'closed';
      continue;
    }
    if (!dishes.length) continue;
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    // The deterministic seed creates 15 orders per weekday and 20 per weekend in its final eight weeks.
    const slots = weekday === 0 || weekday === 6 ? 20 : 15;
    const key = day.replace(/-/g, '');
    const sales = orders.filter((order): order is Order & { completedAt: Date } =>
      order.completedAt !== null && currentBusinessDate(order.completedAt) === day);
    const byCode = new Map(sales.map(sale => [sale.code, sale]));
    if (sales.length !== slots || byCode.size !== slots ||
      Array.from({ length: slots }, (_, i) => `SYN-${key}-${String(i + 1).padStart(3, '0')}`)
        .some(code => !byCode.has(code))) continue;
    // Every seeded order has one item, and the first seven each contain the corresponding fixture dish.
    if (sales.some(sale => sale.items.length !== 1)) continue;
    if (dishes.length === MENU_SKUS.length && sales.some(sale =>
      !dishes.some(dish => dish.id === sale.items[0].menuItemId))) continue;
    forecast.historyDayStatus[index] = 'observed-open';
    const verified = dishes.filter(dish => {
      const slot = MENU_SKUS.indexOf(dish.sku) + 1;
      return byCode.get(`SYN-${key}-${String(slot).padStart(3, '0')}`)?.items[0]?.menuItemId === dish.id;
    });
    const values = new Map<number, number>();
    for (const dish of verified) {
      const lines = sales.flatMap(sale => sale.items).filter(item => item.menuItemId === dish.id);
      if (sales.some(sale => sale.items.some(item => item.menuItemId === dish.id && hasUnreconciledItemCancellation(item, sale.completedAt)))) {
        hasUnreconciledCancellation = true;
        continue;
      }
      const quantities = lines.flatMap(line => [line.quantity, ...line.returnLines.map(entry => entry.quantity)]);
      const upperBound = quantities.reduce((total, quantity) => total + quantity, 0);
      if (!quantities.every(quantity => Number.isSafeInteger(quantity) && quantity > 0) ||
        !Number.isSafeInteger(upperBound)) continue;
      const impossible = lines.some(line => line.returnLines.filter(entry => entry.orderReturn.status === 'COMPLETED' &&
        entry.orderReturn.completedAt && entry.orderReturn.completedAt <= cutoff)
        .reduce((returned, entry) => returned + entry.quantity, 0) > line.quantity);
      if (impossible) continue;
      const [value] = buildDailyDemandPanel(sales, [day], [dish.id], cutoff);
      values.set(dish.id, value.quantity);
    }
    observed.set(day, values);
  }
  forecast.items = dishes.map(dish => ({
    menuItemId: dish.id, name: dish.name, values: history.map(day => observed.get(day)?.get(dish.id) ?? null),
  }));
  if (dishes.length === MENU_SKUS.length && forecast.items.every(item => item.values.every(value => value !== null))) {
    forecast.status = 'ready';
    delete forecast.message;
  } else if (hasUnreconciledCancellation) {
    forecast.message = 'Chưa đối soát được hủy một phần món. Các ô bị ảnh hưởng để trống, không tính là bán 0.';
  }
  return forecast;
}

let demoClient: PrismaClient | undefined;
function getDemoClient(): PrismaClient | undefined {
  const url = process.env.FORECAST_DEMO_DATABASE_URL;
  if (!isSyntheticForecastDatabase(url)) return undefined;
  return demoClient ??= new PrismaClient({ datasources: { db: { url } } });
}

export async function readWeeklyDemoForecast(now = new Date(), client = getDemoClient()): Promise<WeeklyForecast> {
  if (!client) return emptyForecast(now, 'Nguồn dữ liệu mô phỏng chưa được cấu hình.');
  const [menus, orders] = await Promise.all([
    client.menuItem.findMany({ where: { sku: { in: MENU_SKUS } }, select: { id: true, name: true, sku: true } }),
    client.order.findMany({
      where: { status: 'COMPLETED', notes: MARKER, code: { startsWith: 'SYN-' },
        completedAt: { gte: resolveBusinessWindow(history[0]).from, lte: cutoff } },
      select: { code: true, completedAt: true, items: { select: { id: true, orderId: true, menuItemId: true, quantity: true, cancellations: itemCancellationProvenanceSelect, returnLines: {
        where: { orderReturn: { status: 'COMPLETED', completedAt: { lte: cutoff }, note: MARKER,
          returnCode: { startsWith: 'SYN-RETURN-' } } },
        select: { quantity: true, orderReturn: { select: { status: true, completedAt: true } } },
      } } } },
    }),
  ]);
  return buildWeeklyDemoForecast(menus, orders, now);
}
