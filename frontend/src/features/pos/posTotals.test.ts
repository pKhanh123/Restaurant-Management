import { describe, expect, it } from 'vitest';
import type { VoucherValidationResultDto } from '../../api/contracts';
import { posCartTotal, posCheckoutTotal } from './posTotals';

describe('POS payable total', () => {
  const voucher = { code: 'CRISPY10', discountAmount: 7_700, vatAmount: 5_544, finalAmount: 74_844 } as VoucherValidationResultDto;

  it('shows the same voucher total in cart and confirmation, with delivery fee added once', () => {
    expect(posCartTotal(83_160, voucher)).toBe(74_844);
    expect(posCheckoutTotal(83_160, voucher, 'TAKE_AWAY', 0)).toBe(74_844);
    expect(posCheckoutTotal(83_160, voucher, 'DELIVERY', 15_000)).toBe(89_844);
    expect(posCheckoutTotal(83_160, null, 'TAKE_AWAY', 0)).toBe(83_160);
  });
});
