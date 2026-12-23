/** Read-only baseline and procurement smoke run against the isolated synthetic database. */
import { PrismaClient } from '@prisma/client';
import { backtestBaselines, summarizeForecast } from '../modules/forecasting/backtest';
import { buildDailyDemandPanel } from '../modules/forecasting/sales-panel';
import { suggestPurchases } from '../modules/forecasting/procurement';

const url = process.env.DATABASE_URL;
if (!url || new URL(url).pathname !== '/crispy_bite_forecast_demo') throw new Error('Refusing to evaluate outside the synthetic demo database');
const prisma = new PrismaClient({ datasources: { db: { url } } });
const dayMs = 86_400_000;
const localDayEnd = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 17 * 3_600_000);

async function main() {
  const [menus, ingredients, sales] = await Promise.all([
    prisma.menuItem.findMany({ where: { sku: { startsWith: 'SYN-MENU-' } }, select: { id: true, sku: true, menuItemIngredients: { select: { ingredientId: true, quantityRequired: true, yieldPercent: true } } }, orderBy: { sku: 'asc' } }),
    prisma.ingredient.findMany({ where: { sku: { startsWith: 'SYN-ING-' } }, select: { id: true, name: true, unit: true, currentStock: true, minThreshold: true } }),
    prisma.order.findMany({ where: { status: 'COMPLETED', code: { startsWith: 'SYN-' } }, select: {
      completedAt: true, items: { select: { menuItemId: true, quantity: true,
        returnLines: { select: { quantity: true, orderReturn: { select: { status: true, completedAt: true } } } },
      } },
    } }),
  ]);
  if (menus.length !== 7 || sales.length === 0 || sales.some(sale => !sale.completedAt)) throw new Error('Synthetic fixture is missing or incomplete');
  const dates = Array.from({ length: 224 }, (_, index) => new Date(Date.UTC(2026, 3, 21) + index * dayMs).toISOString().slice(0, 10));
  const menuItemIds = menus.map(menu => menu.id);
  const completedSales = sales.filter((sale): sale is typeof sale & { completedAt: Date } => sale.completedAt !== null);
  const finalPanel = buildDailyDemandPanel(completedSales, dates, menuItemIds, localDayEnd(dates.at(-1)!));
  const snapshots = new Map<string, ReturnType<typeof buildDailyDemandPanel>>();
  const testStart = dates.length - 56;
  const origins = [
    ...Array.from({ length: Math.floor((testStart - 28) / 7) }, (_, index) => 28 + index * 7),
    ...Array.from({ length: 8 }, (_, index) => testStart + index * 7),
  ];
  for (const index of origins) {
    const origin = dates[index - 1];
    snapshots.set(origin, buildDailyDemandPanel(completedSales, dates.slice(0, index), menuItemIds, localDayEnd(origin)));
  }
  const { development, test } = backtestBaselines(finalPanel, origin => {
    const snapshot = snapshots.get(origin);
    if (!snapshot) throw new Error(`Missing snapshot ${origin}`);
    return snapshot;
  });
  const reports = ['previous_week', 'four_week_mean'].map(model => ({
    model, development: summarizeForecast(development.filter(row => row.model === model)),
    test: summarizeForecast(test.filter(row => row.model === model)),
  }));
  const selected = [...reports].sort((a, b) => (a.development.wape ?? Infinity) - (b.development.wape ?? Infinity))[0];
  const lastDate = dates.at(-1)!;
  const predictions = Array.from({ length: 7 }, (_, horizonIndex) => menus.map(menu => {
    const itemHistory = finalPanel.filter(row => row.menuItemId === menu.id).map(row => row.quantity);
    const offsets = selected.model === 'previous_week' ? [7] : [7, 14, 21, 28];
    const portions = offsets.reduce((sum, offset) => sum + itemHistory[itemHistory.length + horizonIndex - offset], 0) / offsets.length;
    return { date: new Date(Date.parse(`${lastDate}T00:00:00Z`) + (horizonIndex + 1) * dayMs).toISOString().slice(0, 10), menuItemId: menu.id, portions };
  })).flat();
  const procurement = suggestPurchases(predictions, menus.flatMap(menu => menu.menuItemIngredients.map(line => ({ menuItemId: menu.id, ...line }))), ingredients, 2);
  console.log(JSON.stringify({ source: 'synthetic_demo_database', datasetDays: dates.length, items: menus.length,
    developmentFolds: development.length / (7 * menus.length * 2), testFolds: test.length / (7 * menus.length * 2),
    baselines: reports.map(report => ({ model: report.model, developmentWape: report.development.wape, testWape: report.test.wape,
      testBias: report.test.bias, testByHorizon: report.test.byHorizon })),
    selectedForDemo: selected.model, selectionBasis: 'development WAPE only; test reported once',
    forecastDays: [...new Set(predictions.map(row => row.date))], procurement,
    limitation: 'Synthetic data only. This does not establish real-world forecast accuracy or calibrated confidence.',
  }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
