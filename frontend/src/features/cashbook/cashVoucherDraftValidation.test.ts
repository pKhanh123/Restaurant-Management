import { describe, expect, it } from 'vitest';
import { cashbookActivationErrors, cashVoucherDraftErrors } from './cashVoucherDraftValidation';

const valid = {
  amount: '1000', accountId: 1, categoryId: 2, categoryCount: 1,
  direction: 'PAYMENT' as const, isAdmin: false, occurredAt: '', occurrenceTimeEdited: false, reason: ''
};

describe('manual cash voucher draft', () => {
  it('requires explicit opening balances and a valid nonfuture business date',()=>{
    const accounts=[{id:1,name:'QA cash'}];
    for(const value of ['', ' ', 'bad', '1.5', '-1', '2000000001']) expect(cashbookActivationErrors(accounts,{1:value},'2026-01-01').length).toBeGreaterThan(0);
    expect(cashbookActivationErrors(accounts,{1:'0'},'2026-01-01')).toEqual([]);
    expect(cashbookActivationErrors(accounts,{1:'10'},'2026-02-30').join(' ')).toContain('ngày bắt đầu');
    expect(cashbookActivationErrors(accounts,{1:'10'},'9999-01-01').join(' ')).toContain('tương lai');
  });
  it('explains zero amount and unavailable categories without posting', () => {
    expect(cashVoucherDraftErrors({ ...valid, amount: '0', categoryId: null, categoryCount: 0 })).toEqual([
      'Số tiền phải là số nguyên từ 1 đến 2.000.000.000 đ.',
      'Chưa có danh mục phiếu chi đang hoạt động. Nhờ quản trị viên tạo danh mục trong Cấu hình Sổ quỹ.'
    ]);
    expect(cashVoucherDraftErrors({ ...valid, amount: '-1' })[0]).toContain('Số tiền');
    expect(cashVoucherDraftErrors({ ...valid, amount: '2.5' })[0]).toContain('Số tiền');
    expect(cashVoucherDraftErrors({ ...valid, amount: '2000000001' })[0]).toContain('Số tiền');
  });

  it('accepts a complete positive draft', () => {
    expect(cashVoucherDraftErrors(valid)).toEqual([]);
  });
});
