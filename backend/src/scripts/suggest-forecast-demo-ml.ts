/** Read-only ML forecast → ingredient suggestion for the SYN- demo database. */
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { suggestPurchases, type PortionForecast } from '../modules/forecasting/procurement';

const url = process.env.DATABASE_URL;
if (!url || new URL(url).pathname !== '/crispy_bite_forecast_demo') {
  throw new Error('Refusing to use ML suggestions outside the synthetic demo database');
}
const resultPath = process.argv[2];
if (!resultPath) throw new Error('Usage: node suggest-forecast-demo-ml.js <synthetic-ml-summary.json>');
const result = JSON.parse(readFileSync(resultPath, 'utf8')) as {
  source?: string; marker?: string; datasetDays?: number; testFolds?: number;
  selectedForDemo?: string; mlPassesSyntheticTestGate?: boolean; forecast?: PortionForecast[];
};
if (result.source !== 'synthetic_demo_database' || result.marker !== 'SYNTHETIC_FORECAST_DEMO_v1' ||
    result.datasetDays !== 224 || result.testFolds !== 8 || !Array.isArray(result.forecast) || result.forecast.length !== 49) {
  throw new Error('Expected the complete labeled synthetic ML evaluation');
}
if (result.selectedForDemo === 'random_forest_global_v1' && !result.mlPassesSyntheticTestGate) {
  throw new Error('ML cannot be selected when the synthetic test gate fails');
}
const prisma = new PrismaClient({ datasources: { db: { url } } });

async function main() {
  const [menus, ingredients] = await Promise.all([
    prisma.menuItem.findMany({ where: { sku: { startsWith: 'SYN-MENU-' } }, select: {
      id: true, sku: true, menuItemIngredients: { select: { ingredientId: true, quantityRequired: true, yieldPercent: true } },
    } }),
    prisma.ingredient.findMany({ where: { sku: { startsWith: 'SYN-ING-' } }, select: {
      id: true, name: true, unit: true, currentStock: true, minThreshold: true,
    } }),
  ]);
  if (menus.length !== 7 || ingredients.length !== 7) throw new Error('Synthetic recipes or stock are incomplete');
  const menuIds = new Set(menus.map(menu => menu.id));
  const dates = [...new Set(result.forecast!.map(row => row.date))].sort();
  if (dates.length !== 7 || dates[0] !== '2026-12-01' || dates[6] !== '2026-12-07' ||
      result.forecast!.some(row => !menuIds.has(row.menuItemId)) ||
      dates.some(date => new Set(result.forecast!.filter(row => row.date === date).map(row => row.menuItemId)).size !== 7)) {
    throw new Error('Synthetic forecast does not cover every demo item and expected day');
  }
  const procurement = suggestPurchases(result.forecast!,
    menus.flatMap(menu => menu.menuItemIngredients.map(line => ({ menuItemId: menu.id, ...line }))),
    ingredients, 2);
  console.log(JSON.stringify({ source: result.source, marker: result.marker, selectedForDemo: result.selectedForDemo,
    mlPassesSyntheticTestGate: result.mlPassesSyntheticTestGate, forecastDays: dates,
    forecast: result.forecast, procurement,
    limitation: 'Simulation only. This does not activate ML in the app or validate real sales accuracy.',
  }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
