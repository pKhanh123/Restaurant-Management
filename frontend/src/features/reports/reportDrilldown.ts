import type { EndOfDayConcern, EndOfDayReportFilter, EndOfDayReportMetadata, EndOfDayReportRow } from '../../api/endOfDayReports';

export type ReportDocumentKind = 'invoice' | 'return' | 'voucher';
export type ReportDocumentTarget = { kind: ReportDocumentKind; id: number };
export const documentLabels: Record<ReportDocumentKind, string> = {
  invoice: 'Xem hóa đơn / đơn hàng',
  return: 'Xem phiếu trả hàng',
  voucher: 'Xem phiếu sổ quỹ'
};
// These are AuditLog.targetType values, not labels shown to the user.
export const auditTargetType: Record<ReportDocumentKind, string> = {
  invoice: 'Order',
  return: 'OrderReturn',
  voucher: 'CashVoucher'
};

function target(kind: ReportDocumentKind, id: number | null): ReportDocumentTarget | null {
  return id !== null && Number.isSafeInteger(id) && id > 0 ? { kind, id } : null;
}

export function documentTarget(row: EndOfDayReportRow): ReportDocumentTarget | null {
  const detail = 'detail' in row ? row.detail : row;
  if ('direction' in detail) {
    // Cashbook id is not interchangeable with the originating payment transaction id.
    return target('voucher', detail.cashVoucherId)
      ?? (detail.sourceType === 'SALES_RETURN_REFUND' ? target('return', detail.sourceTransactionId) : null);
  }
  if ('quantityKind' in detail) return target('invoice', detail.orderId);
  if ('cancellationId' in detail) return target('invoice', detail.orderId);
  if (detail.recordType === 'INVOICE') return target('invoice', detail.orderId);
  if (detail.recordType === 'SALES_RETURN') return target('return', detail.orderReturnId);
  return null;
}

export function drillFilter(
  committed: EndOfDayReportFilter,
  metadata: Pick<EndOfDayReportMetadata, 'date' | 'concern'>,
  pickedConcern = metadata.concern
): EndOfDayReportFilter {
  return {
    // Summary sections aggregate across domains, without concern-specific filters.
    ...(metadata.concern === pickedConcern ? committed : {}),
    date: metadata.date,
    fromTime: committed.fromTime,
    toTime: committed.toTime,
    pageSize: committed.pageSize,
    concern: pickedConcern,
    view: 'HORIZONTAL',
    page: 1
  };
}

export const reportDomainBasis: Record<EndOfDayConcern, string> = {
  SALES: 'Hóa đơn theo lúc thu đủ tiền; phiếu trả đã hoàn tất được xếp theo ngày phát sinh trả. Đây là giá trị chứng từ, không phải tiền thực nhận.',
  CASHFLOW: 'Theo lúc thực thu, thực chi hoặc đảo phiếu. Cọc đã thu và cọc khấu trừ vào hóa đơn không phải hai lần thu.',
  GOODS: 'Dòng món đã phục vụ và biến động kho theo thời điểm ghi nhận.',
  CANCELLED_ITEMS: 'Theo thời điểm hủy; giá trị món hủy không phải tiền đã hoàn cho khách.',
  SUMMARY: 'Mỗi nguồn giữ ngày nghiệp vụ riêng: thanh toán, thu/chi, kho và hủy.'
};
