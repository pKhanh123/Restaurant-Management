/** Deterministic weekly backtesting on a complete daily item panel. */
export type DailyDemand = { date: string; menuItemId: number; quantity: number };
export type ForecastRow = {
  origin: string;
  date: string;
  horizon: number;
  menuItemId: number;
  actual: number;
  predicted: number;
  model: 'previous_week' | 'four_week_mean';
};

const DAY_MS = 86_400_000;
const dateTime = (date: string) => {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00.000Z`) : NaN;
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) throw new Error(`Invalid demand date ${date}`);
  return time;
};

export function preparePanel(rows: DailyDemand[]): { dates: string[]; menuItemIds: number[]; values: Map<number, number[]> } {
  if (!rows.length) throw new Error('No daily demand rows');
  const dates = [...new Set(rows.map(row => row.date))].sort();
  dates.forEach(dateTime);
  const menuItemIds = [...new Set(rows.map(row => row.menuItemId))].sort((a, b) => a - b);
  for (let index = 1; index < dates.length; index++) {
    if (dateTime(dates[index]) - dateTime(dates[index - 1]) !== DAY_MS) throw new Error('Daily panel has a missing calendar date');
  }
  const byKey = new Map<string, number>();
  for (const row of rows) {
    if (!Number.isInteger(row.menuItemId) || row.menuItemId < 1 || !Number.isInteger(row.quantity) || row.quantity < 0) throw new Error('Invalid demand row');
    const key = `${row.date}:${row.menuItemId}`;
    if (byKey.has(key)) throw new Error(`Duplicate demand row ${key}`);
    byKey.set(key, row.quantity);
  }
  const values = new Map<number, number[]>();
  for (const menuItemId of menuItemIds) {
    values.set(menuItemId, dates.map(date => {
      const quantity = byKey.get(`${date}:${menuItemId}`);
      if (quantity === undefined) throw new Error(`Incomplete item panel ${date}:${menuItemId}`);
      return quantity;
    }));
  }
  return { dates, menuItemIds, values };
}

export function backtestBaselines(
  rows: DailyDemand[],
  historyAtOrigin: (origin: string) => DailyDemand[],
  testDays = 56,
): { development: ForecastRow[]; test: ForecastRow[] } {
  const panel = preparePanel(rows);
  if (testDays !== 56 || panel.dates.length < 35 + testDays) throw new Error('At least 35 development days and the fixed final 56 test days are required');
  const testStart = panel.dates.length - testDays;
  const development: ForecastRow[] = [];
  const test: ForecastRow[] = [];
  const origins = [
    ...Array.from({ length: Math.floor((testStart - 28) / 7) }, (_, index) => ({ index: 28 + index * 7, destination: development })),
    ...Array.from({ length: 8 }, (_, index) => ({ index: testStart + index * 7, destination: test })),
  ];
  for (const { index: originIndex, destination } of origins) {
    const origin = panel.dates[originIndex - 1];
    const history = preparePanel(historyAtOrigin(origin));
    if (history.dates.length !== originIndex || history.dates.some((date, index) => date !== panel.dates[index]) ||
      history.menuItemIds.length !== panel.menuItemIds.length || history.menuItemIds.some((id, index) => id !== panel.menuItemIds[index])) {
      throw new Error(`History snapshot at ${origin} must contain the complete past panel only`);
    }
    for (const menuItemId of panel.menuItemIds) {
      const values = panel.values.get(menuItemId)!;
      const past = history.values.get(menuItemId)!;
      for (let horizon = 1; horizon <= 7; horizon++) {
        const target = originIndex + horizon - 1;
        const actual = values[target];
        const lastWeek = past[target - 7];
        const fourWeek = [7, 14, 21, 28].map(offset => past[target - offset]);
        for (const [model, predicted] of [
          ['previous_week', lastWeek],
          ['four_week_mean', fourWeek.reduce((sum, value) => sum + value, 0) / 4],
        ] as const) {
          destination.push({ origin: panel.dates[originIndex - 1], date: panel.dates[target], horizon, menuItemId, actual, predicted, model });
        }
      }
    }
  }
  if (!test.length || !development.length) throw new Error('Both development and final test folds are required');
  return { development, test };
}

export function summarizeForecast(rows: ForecastRow[]) {
  if (!rows.length) throw new Error('No forecast rows');
  const actual = rows.reduce((sum, row) => sum + row.actual, 0);
  const absoluteError = rows.reduce((sum, row) => sum + Math.abs(row.predicted - row.actual), 0);
  const bias = rows.reduce((sum, row) => sum + row.predicted - row.actual, 0);
  const underForecast = rows.reduce((sum, row) => sum + Math.max(0, row.actual - row.predicted), 0);
  const overForecast = rows.reduce((sum, row) => sum + Math.max(0, row.predicted - row.actual), 0);
  const byItem = [...new Set(rows.map(row => row.menuItemId))].map(menuItemId => {
    const itemRows = rows.filter(row => row.menuItemId === menuItemId);
    return { menuItemId, mae: itemRows.reduce((sum, row) => sum + Math.abs(row.predicted - row.actual), 0) / itemRows.length };
  });
  const byHorizon = Array.from({ length: 7 }, (_, index) => {
    const horizon = index + 1;
    const horizonRows = rows.filter(row => row.horizon === horizon);
    return { horizon, mae: horizonRows.reduce((sum, row) => sum + Math.abs(row.predicted - row.actual), 0) / horizonRows.length };
  });
  return { count: rows.length, actual, wape: actual === 0 ? null : absoluteError / actual, bias, underForecast, overForecast, byItem, byHorizon };
}
