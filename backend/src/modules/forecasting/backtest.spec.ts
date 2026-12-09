import { describe, expect, it } from 'vitest';
import { backtestBaselines, preparePanel, summarizeForecast, type DailyDemand } from './backtest';

const isoDay = (index: number) => new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10);
const pastOnly = (rows: DailyDemand[]) => (origin: string) => rows.filter(row => row.date <= origin);

describe('weekly demand backtest', () => {
  it('holds out exactly the final eight weeks and compares identical observations', () => {
    const rows: DailyDemand[] = Array.from({ length: 94 }, (_, day) => [1, 2].map(menuItemId => ({
      date: isoDay(day), menuItemId, quantity: menuItemId * (1 + day % 7),
    }))).flat();
    const { development, test } = backtestBaselines(rows, pastOnly(rows));
    expect(test).toHaveLength(8 * 7 * 2 * 2);
    expect(test[0].date).toBe(isoDay(38));
    expect(test.at(-1)?.date).toBe(isoDay(93));
    expect(new Set(test.map(row => `${row.origin}:${row.date}:${row.menuItemId}`)).size).toBe(test.length / 2);
    expect(development.every(row => row.date < isoDay(38))).toBe(true);
    expect(summarizeForecast(test.filter(row => row.model === 'previous_week')).wape).toBe(0);
  });

  it('rejects incomplete and duplicate panels rather than inventing zero-sales days', () => {
    expect(() => preparePanel([{ date: isoDay(0), menuItemId: 1, quantity: 1 }, { date: isoDay(2), menuItemId: 1, quantity: 2 }])).toThrow('missing calendar date');
    expect(() => preparePanel([{ date: isoDay(0), menuItemId: 1, quantity: 1 }, { date: isoDay(0), menuItemId: 1, quantity: 2 }])).toThrow('Duplicate');
  });

  it('keeps WAPE undefined when the actual total is zero', () => {
    const rows: DailyDemand[] = Array.from({ length: 91 }, (_, day) => ({ date: isoDay(day), menuItemId: 1, quantity: 0 }));
    const { test } = backtestBaselines(rows, pastOnly(rows));
    expect(summarizeForecast(test.filter(row => row.model === 'four_week_mean')).wape).toBeNull();
  });

  it('uses fold-specific history, so later returns cannot rewrite earlier predictors', () => {
    const rows: DailyDemand[] = Array.from({ length: 91 }, (_, day) => ({ date: isoDay(day), menuItemId: 1, quantity: 10 }));
    const { test } = backtestBaselines(rows, origin => rows.filter(row => row.date <= origin).map(row => ({
      ...row, quantity: row.date === isoDay(56) ? 2 : row.quantity,
    })));
    const firstAffected = test.find(row => row.model === 'previous_week' && row.date === isoDay(63));
    expect(firstAffected?.predicted).toBe(2);
    expect(firstAffected?.actual).toBe(10);
  });
});
