import { describe, expect, it } from 'vitest';
import data from './synthetic-history-v1.json';
import { decideTeachingModel, readSyntheticWorkflow } from './synthetic-workflow';
import { buildOperationalProcurementPreview, buildTeachingProcurementPreview } from './operational-procurement';

describe('five-step synthetic teaching workflow', () => {
  it('keeps recorded zero, closed, censored and missing demand distinct', () => {
    const w = readSyntheticWorkflow();
    expect(w).toMatchObject({ version: 'syn-workflow-v1', source: 'synthetic', readOnly: true,
      quality: { observedOpenDays: 224, closedDays: 0, missingDays: 0, observedZeroDishDays: 3,
        observedDishDays: 1568, netPortions: 7286, foldCount: 28 } });
    expect(w.quality.scenarios.map(s => [s.id, s.demand, s.recordedSales, s.usable])).toEqual([
      ['open-observed-zero', 0, 0, true], ['closed', null, null, false], ['missing', null, null, false], ['stockout', null, 2, false]
    ]);
  });
  it('compares all three models on the same actual labels and never invents replay actuals', () => {
    const w = readSyntheticWorkflow();
    const rows = w.history.flatMap(week => week.rows);
    expect(rows).toHaveLength(392);
    expect(w.history[0]).toMatchObject({ origin: '2026-10-05', week: '2026-10-06' });
    expect(w.history.at(-1)).toMatchObject({ origin: '2026-11-23', week: '2026-11-24' });
    expect(rows.reduce((sum, row) => sum + row.actual, 0)).toBe(1984);
    expect(w.models.map(m => Number(m.wape!.toFixed(9)))).toEqual([.592741935, .439264113, .424502113]);
    expect(w.diagnostics.byDish).toHaveLength(7);
    expect(w.diagnostics.byHorizon).toHaveLength(7);
    expect(w.diagnostics.byDish.flatMap(g => g.metrics.map(m => m.mae)).every(n => n !== null && n >= 0)).toBe(true);
    expect(w.replay.rows).toHaveLength(49);
    expect(w.replay.rows.every(row => row.actual === null)).toBe(true);
    expect(w.replay.rows[0]).toMatchObject({ date: '2026-12-01', sku: 'SYN-MENU-1',
      previousWeek: 5, fourWeekMean: 4.75, randomForest: 4.114244994 });
  });
  it('fails closed for changed history, incorrect labels, and model provenance', () => {
    expect(() => readSyntheticWorkflow({ ...data, version: 'other' })).toThrow();
    const dup = structuredClone(data); dup.weeks[0].rows[1] = dup.weeks[0].rows[0];
    expect(() => readSyntheticWorkflow(dup)).toThrow();
    const wrong = structuredClone(data); wrong.weeks[0].rows[0][2] = 0;
    expect(() => readSyntheticWorkflow(wrong)).toThrow();
    const wrongBaseline = structuredClone(data); wrongBaseline.previousWeekReplay[0][0] = 500;
    expect(() => readSyntheticWorkflow(wrongBaseline)).toThrow('previous-week');
  });
  it('keeps a verified baseline when RF misses gain, coverage or availability; blocks without a baseline', () => {
    const w = readSyntheticWorkflow();
    expect(w.decision).toMatchObject({ selected: 'four_week_mean', coverage: 1,
      rfWinWeeks: 6, weekCount: 8, requiredGain: .05, relativeGain: .033606206 });
    expect(w.decision.scenarios.map(s => [s.id, s.selected])).toEqual([
      ['missing-candidate', 'four_week_mean'], ['insufficient-coverage', 'four_week_mean'],
      ['underperformance', 'four_week_mean'], ['passes-demo-gate', 'random_forest_global_v1'], ['missing-baseline', 'none']
    ]);
    const sample = { baselineWape: .4, randomForestWape: .36, coverage: 1, baselineUsable: true,
      candidateUsable: true, rfWinWeeks: 5, weekCount: 8 };
    expect(decideTeachingModel(sample).selected).toBe('four_week_mean');
    expect(decideTeachingModel({ ...sample, rfWinWeeks: 6 }).selected).toBe('random_forest_global_v1');
    expect(decideTeachingModel({ ...sample, baselineWape: null }).selected).toBe('none');
  });
  it('converts net BOM to gross kg, counts only verified remaining in-window teaching supply and separates early shortages', () => {
    const w = readSyntheticWorkflow();
    expect(w.procurement).toMatchObject({ status: 'ready', model: 'four_week_mean', cutoff: '2026-12-01',
      reviewOnly: true, managerCanWrite: false });
    const chicken = w.procurement.ingredients.find(i => i.id === 1)!;
    expect(chicken).toMatchObject({ leadDays: 2, suggestedArrival: '2026-12-03', yieldPct: 80, onHand: 1.5,
      safetyStock: 2, plannedUsage: 30.3938, arrivingWithinHorizon: 6, remainingNeed: 24.894, shortageBeforeArrival: 6.013 });
    expect(chicken.recipes[0]).toMatchObject({ netPerPortion: .18, grossPerPortion: .225 });
    expect(chicken.incoming).toMatchObject([
      { id: 'SYN-PO-01', outstanding: 6, counted: true, late: false },
      { id: 'SYN-PO-02', outstanding: 2, counted: false, late: true },
      { id: 'SYN-PO-03', outstanding: 5, counted: false, late: false }
    ]);
    expect(w.procurement.ingredients.find(i => i.id === 3)?.incoming[0]).toMatchObject({ state: 'draft', counted: false });
    expect(w.procurement.ingredients.find(i => i.id === 5)?.incoming[0]).toMatchObject({ eta: null, counted: false });
  });
  it('does not let one provenance cross into the other calculation', () => {
    const normal = { forecast: { source: 'synthetic' as const, menuItemIds: [1], days: [] },
      incoming: [], leadDaysByIngredient: {}, positions: [], recipes: [] };
    expect(buildOperationalProcurementPreview(normal).blockers[0].code).toBe('SYNTHETIC_FORECAST');
    const date = new Date('2026-11-30T17:00:00Z');
    expect(buildTeachingProcurementPreview({ ...normal, forecast: { ...normal.forecast, source: 'verified-operational' } }, date))
      .toMatchObject({ status: 'blocked', sources: { forecast: 'not-connected', inbound: 'synthetic', leadTime: 'synthetic' } });
  });
});
