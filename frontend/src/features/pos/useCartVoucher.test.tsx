import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import type { VoucherValidationResultDto } from '../../api/contracts';
import { validateVoucherApi } from '../../api/vouchers';
import { useCartVoucher } from './useCartVoucher';

vi.mock('../../api/vouchers', () => ({ validateVoucherApi: vi.fn() }));
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
type RenderedScreen = ReactTestRenderer & { update(element: React.ReactElement): void; unmount(): void };

const voucher = (subtotal: number): VoucherValidationResultDto => {
  const discountAmount = Math.round(subtotal * 0.1);
  const vatAmount = Math.round((subtotal - discountAmount) * 0.08);
  return { voucherId: 1, code: 'CRISPY10', title: 'Giảm 10%', discountType: 'PERCENTAGE', discountValue: 10,
    discountAmount, taxableAmount: subtotal - discountAmount, vatAmount, finalAmount: subtotal - discountAmount + vatAmount };
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

describe('POS cart voucher', () => {
  it('revalidates after quantity changes and ignores an older response', async () => {
    const first = deferred<VoucherValidationResultDto>();
    const second = deferred<VoucherValidationResultDto>();
    vi.mocked(validateVoucherApi).mockReset().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    let current!: ReturnType<typeof useCartVoucher>;
    const Harness = ({ subtotal, hasItems }: { subtotal: number; hasItems: boolean }) => {
      current = useCartVoucher(subtotal, hasItems);
      return null;
    };
    let view!: RenderedScreen;
    await act(async () => { view = create(<Harness subtotal={154_000} hasItems />) as RenderedScreen; });
    await act(async () => { current.apply('crispy10'); });
    expect(current.pending).toBe(true);
    expect(validateVoucherApi).toHaveBeenCalledWith('CRISPY10', 154_000);

    await act(async () => { view.update(<Harness subtotal={77_000} hasItems />); });
    expect(current.appliedVoucher).toBeNull();
    expect(current.pending).toBe(true);
    await act(async () => { first.resolve(voucher(154_000)); await first.promise; });
    expect(current.appliedVoucher).toBeNull();
    await act(async () => { second.resolve(voucher(77_000)); await second.promise; });
    expect(current.appliedVoucher?.finalAmount).toBe(74_844);
    expect(current.pending).toBe(false);
    expect(validateVoucherApi).toHaveBeenCalledWith('CRISPY10', 77_000);

    await act(async () => { view.update(<Harness subtotal={0} hasItems={false} />); });
    expect(current.appliedVoucher).toBeNull();
    expect(current.pending).toBe(false);
    await act(async () => { view.unmount(); });
  });

  it('drops a voucher when the changed cart no longer meets its rules', async () => {
    vi.mocked(validateVoucherApi).mockReset().mockResolvedValueOnce(voucher(154_000)).mockRejectedValueOnce(new Error('Chưa đạt giá trị tối thiểu'));
    let current!: ReturnType<typeof useCartVoucher>;
    const Harness = ({ subtotal }: { subtotal: number }) => { current = useCartVoucher(subtotal, true); return null; };
    let view!: RenderedScreen;
    await act(async () => { view = create(<Harness subtotal={154_000} />) as RenderedScreen; });
    await act(async () => { current.apply('CRISPY10'); });
    expect(current.appliedVoucher?.finalAmount).toBe(149_688);
    await act(async () => { view.update(<Harness subtotal={77_000} />); });
    expect(current.appliedVoucher).toBeNull();
    expect(current.error).toBe('Chưa đạt giá trị tối thiểu');
    await act(async () => { view.unmount(); });
  });
});
