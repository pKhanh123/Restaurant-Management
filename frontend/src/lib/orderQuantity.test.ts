import { describe, expect, it } from 'vitest';
import { isOrderQuantityDraft, MAX_ORDER_LINE_QUANTITY, parseOrderQuantity } from './orderQuantity';

describe('direct order quantity draft', () => {
  it.each(['', '0', '000', '12', String(MAX_ORDER_LINE_QUANTITY + 1)])('allows digit-only edit %j', text => {
    expect(isOrderQuantityDraft(text)).toBe(true);
  });

  it.each(['abc', '2 món', '1.5', '1,5', '-2', '+2', '1e2', '12\n', ' 2 ', '２'])('rejects the entire edit %j', text => {
    expect(isOrderQuantityDraft(text)).toBe(false);
  });
});

describe('direct order quantity', () => {
  it.each([['1', 1], ['12', 12], [' 004 ', 4], [String(MAX_ORDER_LINE_QUANTITY), MAX_ORDER_LINE_QUANTITY]])('accepts %s', (raw, expected) => {
    expect(parseOrderQuantity(raw)).toBe(expected);
  });

  it.each(['', ' ', '0', '-2', '1.5', '1,5', '1e2', 'abc', '2147483648', '99999999999999999999'])('rejects %s', raw => {
    expect(parseOrderQuantity(raw)).toBeNull();
  });
});
