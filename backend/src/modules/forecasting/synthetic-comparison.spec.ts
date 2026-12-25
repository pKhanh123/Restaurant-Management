import { describe, expect, it } from 'vitest';
import { readSyntheticComparison } from './synthetic-comparison';

describe('synthetic replay v1', () => {
  it('publishes 49 pairs and keeps the four-week baseline below the 5% improvement gate', () => {
    const { dishes, holdout, days } = readSyntheticComparison();
    expect(dishes.flatMap(d => d.baseline)).toHaveLength(49);
    expect(dishes.flatMap(d => d.randomForest)).toHaveLength(49);
    expect(days.at(-1)).toBe('2026-12-07');
    expect(dishes[0].baseline[0]).toBe(4.75);
    expect(dishes[0].randomForest[0]).toBeCloseTo(4.114244993935907, 8);
    expect(dishes[6].baseline[6]).toBe(4);
    expect(dishes[6].randomForest[6]).toBeCloseTo(4.300995488470484, 8);
    expect(holdout.baselineWape).toBeCloseTo(.4392641129, 8);
    expect(holdout.randomForestWape).toBeCloseTo(.4245021126, 8);
    expect(holdout.relativeGain).toBeLessThan(holdout.requiredGain);
  });
  it('rejects unlabelled, missing, misaligned and inconsistent input instead of filling with zero', () => {
    const p = readSyntheticComparison();
    for (const invalid of [
      { ...p, source: 'real' }, { ...p, days: [...p.days].reverse() },
      { ...p, dishes: p.dishes.slice(1) },
      { ...p, dishes: p.dishes.map(d => ({ ...d, randomForest: [-1, ...d.randomForest.slice(1)] })) },
      { ...p, holdout: { ...p.holdout, relativeGain: 1 } }
    ]) expect(() => readSyntheticComparison(invalid)).toThrow();
  });
});
