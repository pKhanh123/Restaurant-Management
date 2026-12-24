import { sourceTransactionKey } from './cashbook.domain';
export const salesTypes = ['ORDER_PAYMENT', 'RESERVATION_DEPOSIT', 'RESERVATION_REFUND', 'SALES_RETURN_REFUND'] as const;
export type SalesSourceType = typeof salesTypes[number];
export type EntryKind = 'PAYMENT' | 'DEPOSIT_APPLIED' | 'DEPOSIT_RECEIVED' | 'DEPOSIT_REFUND' | 'SALES_REFUND';
export type MoneySource = {
  id: number;
  kind: EntryKind;
  sourceType: SalesSourceType | null;
  amount: number;
  refundDue: number;
  status: string;
  occurredAt: Date;
  method: string | null;
  accountId: number | null;
  orderId: number | null;
  reservationCode: string | null;
};
export type VoucherLink = {
  id: number;
  code: string;
  sourceType: string;
  sourceTransactionId: number | null;
  sourceKey: string;
  occurredAt: Date;
  amount: number;
  accountId: number;
  direction: string;
  status: string;
  paymentMethod: string | null;
};
export type Issue = {
  code: string;
  message: string;
  orderId: number | null;
  voucherId: number | null;
  sourceType: string;
  sourceTransactionId: number | null;
};
export type SourceEntry = {
  kind: EntryKind;
  id: number;
  amount: number;
  status: string;
  occurredAt: Date;
  paymentMethod: string | null;
  reservationCode: string | null;
  voucher: {
    id: number;
    code: string;
  } | null;
};
const localDay = (at: Date) => Math.floor((at.getTime() + 7 * 3_600_000) / 86_400_000);
const completed = (s: MoneySource) => s.status === (s.kind === 'SALES_REFUND' ? 'COMPLETED' : 'SUCCESS');
export const isSalesType = (v: string): v is SalesSourceType => salesTypes.some(x => x === v);

// Accept only an exact, canonical integer key. Disagreement with a second stored
// ID is a data issue, never a reason to guess which invoice to open.
export function voucherSourceId(v: Pick<VoucherLink, 'sourceType' | 'sourceKey' | 'sourceTransactionId'>): number | null {
  if (!isSalesType(v.sourceType)) return null;
  const [, raw] = new RegExp('^' + v.sourceType + ':([1-9][0-9]{0,9})$').exec(v.sourceKey) ?? [];
  const id = Number(raw);
  return id > 0 && id <= 2147483647 && (v.sourceTransactionId === null || v.sourceTransactionId === id) ? id : null;
}
export function invoiceOutstanding(invoiceAmount: number, paymentStatus: string, fulfillmentStatus: string, credited: number): number | null {
  if (fulfillmentStatus === 'CANCELLED' || paymentStatus === 'VOIDED') return 0;
  return paymentStatus === 'PAID' && credited !== invoiceAmount ? null : Math.max(0, invoiceAmount - credited);
}
export function invoiceTotals(invoiceAmount: number, paymentStatus: string, fulfillmentStatus: string, sources: MoneySource[]) {
  const sum = (kind: EntryKind, key: 'amount' | 'refundDue' = 'amount') => sources.reduce((n, s) => n + (s.kind === kind && completed(s) ? s[key] : 0), 0);
  const directReceived = sum('PAYMENT'),
    depositApplied = sum('DEPOSIT_APPLIED'),
    refunded = sum('SALES_REFUND'),
    refundDue = sum('SALES_REFUND', 'refundDue');
  const credited = directReceived + depositApplied;
  // A returned dish reduces the consideration owed; refunding it doesn't reopen an invoice.
  const outstanding = invoiceOutstanding(invoiceAmount, paymentStatus, fulfillmentStatus, credited);
  return {
    invoiceAmount,
    directReceived,
    depositApplied,
    refundDue,
    refunded,
    netReceived: credited - refunded,
    outstanding
  };
}
export function analyzeLinks(sources: MoneySource[], vouchers: VoucherLink[], activatedAt: Date | null) {
  const issues: Issue[] = [];
  const key = (s: MoneySource) => s.sourceType ? sourceTransactionKey(s.sourceType, s.id) : null;
  const bySource = new Map(sources.flatMap(s => {
    const k = key(s);
    return k ? [[k, s] as const] : [];
  }));
  const linked = new Map<string, VoucherLink[]>();
  function issue(code: string, message: string, s?: MoneySource, v?: VoucherLink) {
    issues.push({
      code,
      message,
      orderId: s?.orderId ?? null,
      voucherId: v?.id ?? null,
      sourceType: s?.sourceType ?? v?.sourceType ?? 'ORDER',
      sourceTransactionId: s?.id ?? v?.sourceTransactionId ?? null
    });
  }
  for (const v of vouchers) {
    if (!isSalesType(v.sourceType)) continue;
    const id = voucherSourceId(v);
    if (id === null) {
      issue('SOURCE_ID_CONFLICT', 'Khóa chứng từ và ID giao dịch không khớp hoặc không xác định.', undefined, v);
      continue;
    }
    const k = sourceTransactionKey(v.sourceType, id),
      source = bySource.get(k);
    if (!source) {
      issue('ORPHAN_VOUCHER', 'Không tìm thấy giao dịch đúng loại cho phiếu này.', undefined, v);
      continue;
    }
    const existing = linked.get(k);
    if (existing) existing.push(v);else linked.set(k, [v]);
  }
  const entries: SourceEntry[] = sources.map(s => {
    const k = key(s),
      matches = (k ? linked.get(k) : null) ?? [];
    const v = matches.length === 1 ? matches[0] : undefined;
    if (matches.length > 1) issue('DUPLICATE_VOUCHER', 'Nhiều phiếu cùng nhận một giao dịch nguồn.', s, matches[0]);
    if (!matches.length && k && completed(s) && s.amount > 0 && activatedAt && s.occurredAt >= activatedAt) {
      issue('MISSING_VOUCHER', 'Giao dịch thành công sau kích hoạt chưa có phiếu tương ứng.', s);
    }
    if (v) {
      const outgoing = s.kind === 'SALES_REFUND' || s.kind === 'DEPOSIT_REFUND';
      if (v.amount !== s.amount) issue('AMOUNT_MISMATCH', 'Số tiền trên phiếu khác số tiền của giao dịch.', s, v);
      if (s.accountId !== v.accountId || s.method !== v.paymentMethod) issue('ACCOUNT_MISMATCH', 'Tài khoản quỹ hoặc phương thức thanh toán không khớp.', s, v);
      if (v.direction !== (outgoing ? 'PAYMENT' : 'RECEIPT')) issue('DIRECTION_MISMATCH', 'Chiều thu/chi không khớp giao dịch.', s, v);
      if (localDay(s.occurredAt) !== localDay(v.occurredAt)) issue('POSTING_DAY_MISMATCH', 'Đã nối đúng giao dịch, nhưng ngày trên phiếu khác ngày phát sinh của nguồn (giờ Việt Nam).', s, v);
      const isPosted = v.status === 'POSTED';
      if (isPosted !== completed(s)) issue('STATUS_MISMATCH', 'Trạng thái phiếu không khớp trạng thái giao dịch.', s, v);
    }
    return {
      kind: s.kind,
      id: s.id,
      amount: s.amount,
      status: s.status,
      occurredAt: s.occurredAt,
      paymentMethod: s.method,
      reservationCode: s.reservationCode,
      voucher: v ? {
        id: v.id,
        code: v.code
      } : null
    };
  }).sort((a, b) => +a.occurredAt - +b.occurredAt || a.id - b.id || a.kind.localeCompare(b.kind));
  return {
    entries,
    issues
  };
}
