import { describe, expect, it } from 'vitest';
import { formatWasteQuantity, parseWasteQuantity } from './wasteQuantity';

describe('Vietnamese kitchen waste quantities', () => {
  it.each([
    ['1.500', 1500],
    ['1,5', 1.5],
    ['1.500,25', 1500.25],
    [' 1500 ', 1500],
    [',5', 0.5]
  ])('parses %s as %s', (text, quantity) => {
    expect(parseWasteQuantity(text)).toBe(quantity);
  });

  it.each(['', '0', '0,0', '-1', '1.5', '15.00', '1.000.00', '1.500,', '1e3', '1'.repeat(310)])('rejects %s', text => {
    expect(parseWasteQuantity(text)).toBeNull();
  });

  it.each([1500, 1.5, 1500.25])('accepts the displayed stock of %s as input', quantity => {
    expect(parseWasteQuantity(formatWasteQuantity(quantity))).toBe(quantity);
  });
});
