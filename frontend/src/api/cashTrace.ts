import type { CashbookDirection } from './cashbook';

export interface CashIssue {
  code: string; message: string; orderId: number | null; voucherId: number | null;
  sourceType: string; sourceTransactionId: number | null;
}
export type CashEntryKind = 'PAYMENT' | 'DEPOSIT_APPLIED' | 'DEPOSIT_RECEIVED' | 'DEPOSIT_REFUND' | 'SALES_REFUND';
export interface CashEntry {
  kind: CashEntryKind; id: number; amount: number; status: string; occurredAt: string; paymentMethod: string | null;
  reservationCode: string | null; voucher: { id: number; code: string } | null;
}
export interface InvoiceReconciliation {
  reservationId?: number | null;
  totals: { invoiceAmount: number; directReceived: number; depositApplied: number; refundDue: number; refunded: number; netReceived: number; outstanding: number | null };
  entries: CashEntry[]; issues: CashIssue[];
}
export interface VoucherSource {
  salesReturn?: {id:number; code:string};
  procurement?: {supplier:{id:number;code:string}|null;purchaseReceipt:{id:number;code:string}|null;purchaseReturn:{id:number;code:string}|null;paymentId:number|null};
  orders: Array<{ id: number; code: string }>; reservation: { id: number; code: string } | null; reason: string | null;
}
export interface DailyInvoiceSummary {
  invoiceCount: number; invoiceAmount: number; directReceived: number; depositApplied: number; refunded: number; netReceived: number; outstanding: number | null; unverifiedCount: number;
}
export interface CashReconciliation { date: string; activatedAt: string | null; invoiceSummary: DailyInvoiceSummary; issues: CashIssue[] }
export interface CashDrawerShift {
  id: number; accountId: number; status: 'OPEN' | 'CLOSED'; openingFloat: number; openedAt: string;
  openedBy: { id: number; name: string }; closedAt: string | null; closedBy: { id: number; name: string } | null;
  cashReceipts: number; cashPayments: number; expectedCash: number; countedCash: number | null; variance: number | null; varianceReason: string | null;
}
export interface CashPage<T> { items: T[]; total: number; page: number; pageSize: number }
export interface CashDrawerVoucher { id: number; code: string; direction: CashbookDirection; amount: number; occurredAt: string; sourceType: string }
export interface CashDrawerDetail { shift: CashDrawerShift; vouchers: CashPage<CashDrawerVoucher> }
