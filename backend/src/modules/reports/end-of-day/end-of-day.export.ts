import * as XLSX from 'xlsx';
import { ApiError } from '../../../lib/api-error';
import type { EndOfDayConcern, EndOfDayReportResponse } from './end-of-day.types';

export const END_OF_DAY_EXPORT_MAX_ROWS = 50_000;
/** Serialized source-data budget, not a measurement of total process heap. */
export const END_OF_DAY_EXPORT_MAX_SOURCE_BYTES = 32 * 1024 * 1024;

export function reportExportTooLarge(estimatedRows: number, maxRows = END_OF_DAY_EXPORT_MAX_ROWS): ApiError {
  return new ApiError(413, 'REPORT_EXPORT_TOO_LARGE',
    'Báo cáo vượt giới hạn xuất Excel. Vui lòng thu hẹp khoảng thời gian hoặc bộ lọc.', { estimatedRows, maxRows });
}

type ExportSnapshot = EndOfDayReportResponse<unknown, unknown> & { filters?: object };
type CellValue = string | number | boolean;
function cellValue(value: unknown): CellValue {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  return JSON.stringify(value);
}

function keyValues(value: unknown, prefix = '', skipArrays = false): { key: string; value: CellValue }[] {
  if (skipArrays && Array.isArray(value)) return [];
  if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
    return Object.entries(value).flatMap(([key, child]) => keyValues(child, prefix ? `${prefix}.${key}` : key, skipArrays));
  }
  return [{ key: prefix, value: cellValue(value) }];
}


type Domain = Exclude<EndOfDayConcern, 'SUMMARY'>;
type Detail = Record<string, unknown>;
type Column = readonly [key: string, label: string];
const columns: Record<Domain, readonly Column[]> = {
  SALES: [
    ['recordType', 'Loại hóa đơn'], ['occurredAt', 'Thanh toán / ghi nhận trả'], ['documentCode', 'Chứng từ'],
    ['sourceOrderCode', 'Đơn gốc'], ['amount', 'Giá trị ký dấu (VND)'], ['finalAmount', 'Giá trị hóa đơn (VND)'],
    ['totalRefundDue', 'Phải hoàn (VND)'], ['goodsAmount', 'Tiền hàng (VND)'], ['discountAmount', 'Giảm giá (VND)'],
    ['vatAmount', 'VAT (VND)'], ['deliveryFee', 'Phí giao (VND)'], ['paymentMethods', 'Phương thức thanh toán'],
    ['customerName', 'Khách hàng'], ['receiverEmployeeName', 'Người nhận'], ['creatorUserName', 'Người tạo'],
    ['delivery', 'Giao hàng'], ['areaName', 'Khu vực'], ['tableNumber', 'Bàn'],
    ['legacyPaymentMethodFallback', 'Phương thức lịch sử'], ['orderId', 'ID đơn'], ['orderReturnId', 'ID trả hàng'],
    ['customerId', 'ID khách'], ['receiverEmployeeId', 'ID người nhận'], ['creatorUserId', 'ID người tạo'],
    ['areaId', 'ID khu vực'], ['tableId', 'ID bàn']
  ],
  CASHFLOW: [
    ['sourceType', 'Nguồn thu chi'], ['occurredAt', 'Thời điểm dòng tiền'], ['documentCode', 'Chứng từ'],
    ['direction', 'Thu / chi'], ['amount', 'Tiền thực thu (+) / chi (-) (VND)'],
    ['paymentMethod', 'Phương thức thanh toán'], ['accountName', 'Tài khoản'], ['categoryName', 'Danh mục'],
    ['reconciliationStatus', 'Đối soát'], ['externalReference', 'Tham chiếu'], ['refundCompletedAt', 'Thời điểm hoàn'],
    ['customerName', 'Khách hàng'], ['creatorUserName', 'Người tạo'], ['key', 'Khóa giao dịch'],
    ['sourceTransactionId', 'ID giao dịch nguồn'], ['cashVoucherId', 'ID phiếu thu chi'], ['reversalOfId', 'ID phiếu đảo'],
    ['customerId', 'ID khách'], ['creatorUserId', 'ID người tạo'], ['accountId', 'ID tài khoản'], ['categoryId', 'ID danh mục']
  ],
  GOODS: [
    ['recordType', 'Món phục vụ / biến động kho'], ['occurredAt', 'Phục vụ / biến động'], ['documentCode', 'Chứng từ'],
    ['inventoryType', 'Loại biến động kho'], ['itemSku', 'Mã SKU'], ['itemName', 'Tên hàng'], ['quantityKind', 'Loại số lượng'],
    ['quantity', 'Số lượng ký dấu'], ['unit', 'Đơn vị'], ['unitPrice', 'Đơn giá (VND)'],
    ['saleItemAmount', 'Thành tiền món phục vụ (VND)'], ['costAmount', 'Giá vốn gốc (VND)'],
    ['signedCostAmount', 'Biến động giá vốn ký dấu (VND)'], ['amount', 'Giá trị dòng (không cộng lẫn hai loại)'],
    ['creatorUserName', 'Người tạo'], ['note', 'Ghi chú'], ['dataQuality', 'Chất lượng dữ liệu'],
    ['catalogLabelSource', 'Nguồn tên hàng'], ['rowKey', 'Khóa dòng'], ['orderId', 'ID đơn'], ['orderItemId', 'ID dòng đơn'],
    ['inventoryTransactionId', 'ID giao dịch kho'], ['menuItemId', 'ID món'], ['ingredientId', 'ID nguyên liệu'], ['creatorUserId', 'ID người tạo']
  ],
  CANCELLED_ITEMS: [
    ['source', 'Loại hủy'], ['occurredAt', 'Thời điểm hủy'], ['documentCode', 'Chứng từ'], ['menuItemSku', 'Mã món'],
    ['menuItemName', 'Tên món'], ['quantity', 'Số phần hủy'], ['unitPrice', 'Đơn giá (VND)'],
    ['lineAmount', 'Giá trị phần hủy (VND)'], ['reason', 'Lý do'], ['cancelledByUserName', 'Người hủy'],
    ['orderStatusSnapshot', 'Trạng thái đơn lúc hủy'], ['preparationStateSnapshot', 'Chế biến lúc hủy'],
    ['inventoryEffect', 'Ảnh hưởng kho'], ['dataQuality', 'Chất lượng dữ liệu'], ['creatorUserName', 'Người tạo'],
    ['receiverEmployeeName', 'Người nhận'], ['delivery', 'Giao hàng'], ['areaName', 'Khu vực'], ['tableNumber', 'Bàn'],
    ['rowKey', 'Khóa dòng'], ['sourceKey', 'Khóa nguồn'], ['cancellationId', 'ID hủy'], ['orderId', 'ID đơn'],
    ['orderItemId', 'ID dòng đơn'], ['menuItemId', 'ID món'], ['cancelledByUserId', 'ID người hủy'],
    ['inventoryWasteId', 'ID hao hụt'], ['creatorUserId', 'ID người tạo'], ['receiverEmployeeId', 'ID người nhận'],
    ['areaId', 'ID khu vực'], ['tableId', 'ID bàn']
  ]
};
const domains = Object.keys(columns) as Domain[];
const names: Record<Domain, string> = { SALES: 'Bán hàng', CASHFLOW: 'Thu chi', GOODS: 'Hàng hóa', CANCELLED_ITEMS: 'Hủy món' };
const normalization: Record<Domain, string> = {
  SALES: 'Hóa đơn theo ngày thanh toán; trả hàng theo ngày ghi nhận trả. Giá trị không phải tiền thực thu.',
  CASHFLOW: 'Thu chi theo giao dịch thực tế: thu dương, chi âm. Không dùng số tiền hóa đơn thay cho giao dịch.',
  GOODS: 'Món theo thời điểm phục vụ; kho theo thời điểm biến động. Không cộng khác đơn vị hoặc cộng tiền món với giá vốn.',
  CANCELLED_ITEMS: 'Theo thời điểm hủy. Giá trị phần hủy phục vụ đối soát, không trừ thêm vào doanh thu.'
};
const summaryColumns = ['Nhóm', 'Loại bản ghi', 'Thời điểm', 'Chứng từ', 'Khóa nguồn'];
const metricNames: Record<string, string> = {
  completedInvoiceCount: 'Số hóa đơn đã thanh toán', grossInvoiceValue: 'Giá trị hóa đơn (VND)',
  salesReturnValue: 'Giá trị trả hàng (VND)', netInvoiceValue: 'Giá trị hóa đơn thuần (VND)', goodsAmount: 'Tiền hàng (VND)',
  discountAmount: 'Giảm giá (VND)', vatAmount: 'VAT (VND)', deliveryFee: 'Phí giao (VND)',
  totalReceipts: 'Tổng thu (VND)', totalPayments: 'Tổng chi (VND)', netCashFlow: 'Thu chi thuần (VND)',
  unreconciledCount: 'Số giao dịch chưa đối soát', byPaymentMethod: 'Theo phương thức thanh toán', byAccount: 'Theo tài khoản',
  byCategory: 'Theo danh mục', bySource: 'Theo nguồn giao dịch', eventCount: 'Số giao dịch',
  saleItemCount: 'Dòng món đã phục vụ', soldMenuItemQuantity: 'Số phần đã phục vụ', saleItemAmount: 'Giá trị món đã phục vụ (VND)',
  inventoryEventCount: 'Số biến động kho', inventoryQuantityByUnit: 'Lượng biến động theo đơn vị', stockInCost: 'Chi phí nhập kho (VND)',
  purchaseReturnCost: 'Chi phí trả nhà cung cấp (VND)', autoDeductCost: 'Chi phí xuất bán (VND)', salesReturnCost: 'Giá vốn hàng trả (VND)',
  netSalesCogs: 'Giá vốn bán hàng thuần (VND)', kitchenWasteCost: 'Chi phí hao hụt bếp (VND)', manualAdjustmentCost: 'Điều chỉnh giá vốn (VND)',
  voidRestoreCost: 'Chi phí hoàn kho (VND)', cancelledOrderCount: 'Số đơn hủy', cancelledItemCount: 'Số dòng món hủy',
  cancelledQuantity: 'Số phần hủy', cancelledLineAmount: 'Giá trị phần hủy (VND)', unrecognizedLineAmount: 'Giá trị chưa ghi nhận (VND)',
  historicalFallbackRows: 'Dòng dữ liệu lịch sử', byReason: 'Theo lý do hủy', byCancelledByUser: 'Theo người hủy',
  byPreparationState: 'Theo trạng thái bếp', byInventoryEffect: 'Theo ảnh hưởng kho', quantity: 'Số lượng',
  lineAmount: 'Giá trị dòng (VND)', rowCount: 'Số dòng', totalRows: 'Tổng số dòng',
  estimatedContributionBeforeWaste: 'Đóng góp ước tính trước hao hụt (VND)',
  estimatedContributionAfterWaste: 'Đóng góp ước tính sau hao hụt (VND)',
  legacyPaymentMethodFallbackRows: 'Dòng phương thức thanh toán lịch sử', quantitySignMismatchRows: 'Dòng kho sai dấu',
  suppressedNonCashReservationVoucherCount: 'Chứng từ phi tiền mặt đã loại trùng', conflictingVoucherIdentityCount: 'Chứng từ xung đột định danh'
};
const summaryGroups: Record<string, string> = { sales: names.SALES, cashflow: names.CASHFLOW, goods: names.GOODS,
  cancellations: names.CANCELLED_ITEMS };
const metricLabel = (path: string) => {
  const segments = path.split('.');
  const leaf = segments.at(-1)!;
  const group = segments.map(segment => summaryGroups[segment]).find(Boolean);
  return group ? group + ' / ' + (metricNames[leaf] ?? leaf) : metricNames[leaf] ?? leaf;
};
const breakdownColumns = ['metric', 'label', 'value', 'unit', 'quantity', 'totalReceipts', 'totalPayments', 'netCashFlow', 'eventCount', 'rowCount', 'lineAmount', 'cancelledByUserId'];
const breakdownHeaders = ['Mã nhóm chỉ tiêu', 'Nhãn nhóm chỉ tiêu', 'Nhóm chi tiết', 'Mã nhóm chi tiết', 'Đơn vị',
  'Số lượng', 'Tổng thu (VND)', 'Tổng chi (VND)', 'Thu chi thuần (VND)', 'Số sự kiện', 'Số dòng', 'Giá trị dòng (VND)', 'ID người hủy'];
const filterKeys = [
  'fromTime', 'toTime', 'customerId', 'receiverEmployeeId', 'creatorUserId', 'paymentMethods', 'delivery',
  'areaId', 'tableId', 'cancelReason', 'recordTypes', 'search', 'sortBy', 'sortOrder'
] as const;

function appendSheet(book: XLSX.WorkBook, name: string, fields: string[], rows: Iterable<CellValue[]>, estimatedRows: number) {
  const sheet = XLSX.utils.aoa_to_sheet([fields]);
  // Bound transient arrays while materializing a maximum-sized export.
  let batch: CellValue[][] = [];
  for (const row of rows) {
    for (const value of row) if (typeof value === 'string' && value.length > 32767) throw reportExportTooLarge(estimatedRows);
    batch.push(row);
    if (batch.length === 500) {
      XLSX.utils.sheet_add_aoa(sheet, batch, { origin: -1 });
      batch = [];
    }
  }
  if (batch.length) XLSX.utils.sheet_add_aoa(sheet, batch, { origin: -1 });
  if (sheet['!ref']) sheet['!autofilter'] = { ref: sheet['!ref'] };
  XLSX.utils.book_append_sheet(book, sheet, name);
}

function* detailRows(rows: Iterable<Detail>, fields: readonly Column[]) {
  for (const row of rows) {
    yield fields.map(([key]) => key === 'saleItemAmount'
      ? cellValue(row.recordType === 'SALE_ITEM' ? row.amount : null) : cellValue(row[key]));
  }
}

function* breakdownRows(value: unknown, prefix = ''): Generator<Detail> {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item && typeof item === 'object') yield { ...item, metric: prefix };
    }
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      yield* breakdownRows(child, prefix ? `${prefix}.${key}` : key);
    }
  }
}

export function serializeEndOfDayWorkbook(snapshot: ExportSnapshot, limits: { maxBytes?: number } = {}): Buffer {
  const estimatedRows = Math.max(snapshot.pagination.totalRows, snapshot.rows.length);
  if (estimatedRows > END_OF_DAY_EXPORT_MAX_ROWS) throw reportExportTooLarge(estimatedRows);
  const maxBytes = Math.min(limits.maxBytes ?? END_OF_DAY_EXPORT_MAX_SOURCE_BYTES, END_OF_DAY_EXPORT_MAX_SOURCE_BYTES);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw ApiError.badRequest('Giới hạn dữ liệu xuất không hợp lệ');
  // Count each section before constructing any workbook; avoid a second full snapshot string.
  let bytes = 0;
  for (const section of [snapshot.metadata, snapshot.summary, snapshot.filters ?? {}, snapshot.filterOptions, snapshot.pagination, ...snapshot.rows]) {
    bytes += Buffer.byteLength(JSON.stringify(section), 'utf8');
    if (bytes > maxBytes) throw reportExportTooLarge(estimatedRows);
  }

  const book = XLSX.utils.book_new();
  const append = (name: string, fields: string[], rows: Iterable<CellValue[]>) => appendSheet(book, name, fields, rows, estimatedRows);
  const concern = snapshot.metadata.concern;
  const activeDomains = concern === 'SUMMARY' ? domains : [concern];
  const details: Record<Domain, Detail[]> = { SALES: [], CASHFLOW: [], GOODS: [], CANCELLED_ITEMS: [] };
  if (concern === 'SUMMARY') {
    const rows = snapshot.rows as Detail[];
    // Provide a slim chronological index without duplicating all detail cells.
    const indexRows = function* () {
      for (const row of rows) {
        const domain = row.domain as Domain;
        const detail = row.detail as Detail;
        if (!domains.includes(domain) || !detail) continue;
        details[domain].push(detail);
        yield [names[domain], cellValue(row.recordKind), cellValue(row.occurredAt), cellValue(detail.documentCode), cellValue(row.sourceKey)];
      }
    };
    append('Data', summaryColumns, indexRows());
  } else {
    append('Data', columns[concern].map(([, label]) => label), detailRows(snapshot.rows as Detail[], columns[concern]));
  }

  const summary = keyValues(snapshot.summary, '', true);
  const requestedFilters = Object.fromEntries(Object.entries(snapshot.filters ?? {})
    .filter(([key, value]) => filterKeys.some(filter => filter === key) && value != null));
  const localTime = new Intl.DateTimeFormat('en-GB', { timeZone: snapshot.metadata.timezone,
    dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' });
  const metadata = keyValues({ ...snapshot.metadata, hasData: snapshot.hasData, filters: requestedFilters,
    fromLocal: localTime.format(new Date(snapshot.metadata.from)), toLocalExclusive: localTime.format(new Date(snapshot.metadata.to)),
    exportedRows: snapshot.rows.length, pagination: snapshot.pagination });
  append('Summary', ['key', 'Chỉ tiêu', 'value'], summary.map(({ key, value }) => [key, metricLabel(key), value]));
  append('Metadata', ['key', 'value'], metadata.map(({ key, value }) => [key, value]));
  function* formattedBreakdowns() {
    for (const row of breakdownRows(snapshot.summary)) {
      const [metric, ...values] = breakdownColumns.map(key => cellValue(row[key]));
      yield [metric, metricLabel(String(metric)), ...values];
    }
  }
  append('Breakdowns', breakdownHeaders, formattedBreakdowns());
  if (concern === 'SUMMARY') {
    for (const domain of domains) {
      append(names[domain], columns[domain].map(([, label]) => label), detailRows(details[domain], columns[domain]));
    }
  }
  const explanation = [
    ['', 'Dữ liệu trong phạm vi báo cáo', snapshot.hasData ? 'Có' : 'Không có bản ghi phù hợp'],
    ['', 'Múi giờ', snapshot.metadata.timezone],
    ['', 'Mốc thời gian', 'Các cột thời điểm xuất ở dạng ISO UTC; phạm vi xem tính theo múi giờ Việt Nam, không gồm mốc kết thúc.'],
    ...activeDomains.flatMap(domain => [
      [names[domain], '', normalization[domain]],
      ...columns[domain].map(([key, label]) => [names[domain], key, label])
    ])
  ];
  append('Hướng dẫn', ['Nhóm', 'Cột', 'Ý nghĩa'], explanation);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer;
}
