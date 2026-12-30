import type { CashbookDirection } from '../../api/cashbook';
import { cashbookDateBoundary, cashbookOccurrenceTime } from './cashbookViewModel';
import { vietnamDate } from '../../lib/vietnamDate';

export function cashbookActivationErrors(accounts: ReadonlyArray<{id:number;name:string}>, balances: Record<number,string>, date: string): string[] {
  const errors: string[] = [];
  if (!accounts.length) errors.push('Chưa có tài khoản đang hoạt động để kích hoạt.');
  if (!cashbookDateBoundary(date) || date > vietnamDate()) errors.push('Chọn ngày bắt đầu hợp lệ, không ở tương lai (giờ Việt Nam).');
  for (const account of accounts) {
    const text = balances[account.id] ?? '';
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text)) || Number(text) > 2_000_000_000) {
      errors.push(`${account.name}: nhập số dư nguyên từ 0 đến 2.000.000.000 đ; ghi rõ 0 nếu không có tiền.`);
    }
  }
  return errors;
}

export function cashVoucherDraftErrors(input: {
  amount: string;
  accountId: number | null;
  categoryId: number | null;
  categoryCount: number;
  direction: CashbookDirection;
  isAdmin: boolean;
  occurredAt: string;
  occurrenceTimeEdited: boolean;
  reason: string;
}): string[] {
  const errors: string[] = [];
  const amount = Number(input.amount);
  if (!input.amount.trim() || !Number.isInteger(amount) || amount <= 0 || amount > 2_000_000_000) {
    errors.push('Số tiền phải là số nguyên từ 1 đến 2.000.000.000 đ.');
  }
  if (!input.accountId) errors.push('Chọn tài khoản quỹ phù hợp với phương thức.');
  if (!input.categoryId) {
    errors.push(input.categoryCount === 0
      ? `Chưa có danh mục phiếu ${input.direction === 'PAYMENT' ? 'chi' : 'thu'} đang hoạt động. Nhờ quản trị viên tạo danh mục trong Cấu hình Sổ quỹ.`
      : 'Chọn danh mục thu/chi.');
  }
  if (input.isAdmin) {
    const value = cashbookOccurrenceTime(input.occurredAt);
    const occurred = value ? new Date(value) : null;
    if (!occurred) errors.push('Thời điểm phát sinh không hợp lệ.');
    else if (input.occurrenceTimeEdited && occurred.getTime() > Date.now()) errors.push('Không thể ghi sổ trong tương lai.');
    else if (input.occurrenceTimeEdited && occurred.getTime() < Date.now() && input.reason.trim().length < 3) {
      errors.push('Nhập lý do ít nhất 3 ký tự khi ghi lùi thời điểm.');
    }
  }
  return errors;
}
