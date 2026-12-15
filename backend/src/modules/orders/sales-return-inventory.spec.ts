import { describe, expect, it } from 'vitest';
import { planSingleLineInventoryReversal, readInventoryDecision } from './sales-return-inventory';

const deduction = { id: 71, ingredientId: 3, quantity: -0.3, costAmount: 10001 };

describe('sales return stock provenance', () => {
  it('uses cumulative shares of the original deduction and drains the entire cost on full return', () => {
    const first = planSingleLineInventoryReversal(3, 0, 1, [deduction], []);
    expect(first.decision).toEqual({ status: 'APPLIED', sourceTransactionIds: [71] });
    expect(first.adjustments[0].quantity).toBeCloseTo(0.1);
    expect(first.adjustments[0].costAmount).toBe(3333);

    const second = planSingleLineInventoryReversal(3, 1, 1, [deduction], first.adjustments);
    expect(second.adjustments[0].costAmount).toBe(3334);

    const last = planSingleLineInventoryReversal(3, 2, 1, [deduction], [...first.adjustments, ...second.adjustments]);
    const movements = [...first.adjustments, ...second.adjustments, ...last.adjustments];
    expect(movements.reduce((cost, row) => cost + row.costAmount, 0)).toBe(10001);
    expect(movements.reduce((quantity, row) => quantity + row.quantity, 0)).toBe(0.3);
  });

  it('does not invent original deductions or undo an inconsistent older stock entry', () => {
    expect(planSingleLineInventoryReversal(3, 0, 1, [], [])).toEqual({
      decision: { status: 'MANUAL_REVIEW', reason: 'MISSING_DEDUCTIONS' }, adjustments: []
    });
    expect(planSingleLineInventoryReversal(3, 1, 1, [deduction], [])).toEqual({
      decision: { status: 'MANUAL_REVIEW', reason: 'PRIOR_STOCK_MISMATCH' }, adjustments: []
    });
    expect(planSingleLineInventoryReversal(3, 1, 1, [deduction], [{
      ingredientId: 3, quantity: 0.1, costAmount: 4000
    }])).toEqual({ decision: { status: 'MANUAL_REVIEW', reason: 'PRIOR_STOCK_MISMATCH' }, adjustments: [] });
  });

  it('returns an explicit review state for a legacy return without recorded inventory disposition', () => {
    expect(readInventoryDecision(undefined)).toEqual({ status: 'MANUAL_REVIEW', reason: 'UNKNOWN_LEGACY_HISTORY' });
  });
});
