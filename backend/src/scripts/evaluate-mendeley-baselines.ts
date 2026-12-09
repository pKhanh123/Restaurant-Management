/** Reproducible baseline evaluation on the external Mendeley dataset. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { backtestBaselines, summarizeForecast } from '../modules/forecasting/backtest';
import { MENDELEY_DATASET, parseMendeleyDemandCsv } from '../modules/forecasting/mendeley-panel';

const path = process.argv[2];
if (!path) throw new Error('Usage: node dist/src/scripts/evaluate-mendeley-baselines.js <data_preprocessed.csv>');
const bytes = readFileSync(path);
const sha256 = createHash('sha256').update(bytes).digest('hex');
if (sha256 !== MENDELEY_DATASET.sha256) throw new Error('Mendeley CSV SHA-256 does not match the pinned version 1 file');

const rows = parseMendeleyDemandCsv(bytes.toString('utf8'));
const { development, test } = backtestBaselines(rows, origin => rows.filter(row => row.date <= origin));
const models = ['previous_week', 'four_week_mean'] as const;
const baselines = models.map(model => ({
  model,
  development: summarizeForecast(development.filter(row => row.model === model)),
  test: summarizeForecast(test.filter(row => row.model === model)),
}));
const selectedByDevelopment = [...baselines].sort((a, b) => (a.development.wape ?? Infinity) - (b.development.wape ?? Infinity))[0].model;
console.log(JSON.stringify({
  source: 'external_mendeley',
  doi: MENDELEY_DATASET.doi,
  license: MENDELEY_DATASET.license,
  sha256,
  window: { startDate: MENDELEY_DATASET.startDate, endDate: MENDELEY_DATASET.endDate, days: rows.length / MENDELEY_DATASET.dishes.length },
  dishes: MENDELEY_DATASET.dishes.map((name, index) => ({ id: index + 1, name })),
  developmentFolds: development.length / (7 * MENDELEY_DATASET.dishes.length * models.length),
  testFolds: test.length / (7 * MENDELEY_DATASET.dishes.length * models.length),
  selectedByDevelopment,
  baselines,
  limitation: 'External Stuttgart sales data; no Crispy Bite orders, recipe history or stock. No ML selection or inventory accuracy is claimed.',
}, null, 2));
