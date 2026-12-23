import { describe, expect, it } from 'vitest';
import { suggestPurchases, type PortionForecast } from './procurement';

const forecasts: PortionForecast[] = Array.from({ length: 7 }, (_, index) => ({
  date: new Date(Date.UTC(2026, 11, 1 + index)).toISOString().slice(0, 10), menuItemId: 1, portions: 2,
}));

describe('advisory procurement', () => {
  it('dự báo nhu cầu theo lượng nguyên liệu thô sau quy đổi thu hồi', () => {
    const result = suggestPurchases(forecasts, [{ menuItemId: 1, ingredientId: 3, quantityRequired: 0.1, yieldPercent: 80 }], [
      { id: 3, name: 'Rau thô', unit: 'kg', currentStock: 0, minThreshold: 0 }
    ], 0);
    expect(result.suggestions[0].demandSevenDays).toBe(1.75);
  });
  it('converts portions through the current recipe and explains the order quantity', () => {
    const result = suggestPurchases(forecasts, [{ menuItemId: 1, ingredientId: 3, quantityRequired: 0.5 }], [
      { id: 3, name: 'Gà', unit: 'kg', currentStock: 2, minThreshold: 1 },
    ], 2);
    expect(result.suggestions[0]).toMatchObject({ demandSevenDays: 7, suggestedQuantity: 6, preArrivalShortage: 0 });
    expect(result.suggestions[0].reason).toContain('7 kg');
  });

  it('flags missing recipes and shortage before supplier arrival', () => {
    const result = suggestPurchases([...forecasts, { ...forecasts[0], menuItemId: 2, portions: 1 }],
      [{ menuItemId: 1, ingredientId: 3, quantityRequired: 1 }],
      [{ id: 3, name: 'Gà', unit: 'kg', currentStock: 1, minThreshold: 0 }], 2);
    expect(result.missingRecipeItemIds).toEqual([2]);
    expect(result.suggestions[0].preArrivalShortage).toBe(3);
  });

  it('rejects duplicate and nonconsecutive item forecasts', () => {
    expect(() => suggestPurchases([...forecasts, forecasts[0]], [], [], 0)).toThrow('Duplicate item forecast');
    const gap = forecasts.map(row => ({ ...row }));
    gap[6].date = '2026-12-08';
    expect(() => suggestPurchases(gap, [], [], 0)).toThrow('consecutive');
  });
});
