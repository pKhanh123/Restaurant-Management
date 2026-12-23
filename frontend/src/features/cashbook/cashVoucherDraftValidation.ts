import type { CashbookDirection } from '../../api/cashbook';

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
    const occurred = new Date(input.occurredAt);
    if (!input.occurredAt || Number.isNaN(occurred.getTime())) errors.push('Thời điểm phát sinh không hợp lệ.');
    else if (input.occurrenceTimeEdited && occurred.getTime() < Date.now() && input.reason.trim().length < 3) {
      errors.push('Nhập lý do ít nhất 3 ký tự khi ghi lùi thời điểm.');
    }
  }
  return errors;
}
