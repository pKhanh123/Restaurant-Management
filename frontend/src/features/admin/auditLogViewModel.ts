import type { AuditLogDto } from '../../api/contracts';

type JournalEntry = Omit<AuditLogDto, 'action'> & { action: string };

const actionLabels: Readonly<Record<string, string>> = {
  MENU_CATEGORY_CREATED: 'Tạo nhóm món', MENU_CATEGORY_UPDATED: 'Cập nhật nhóm món',
  MENU_CATEGORY_DELETED: 'Xóa nhóm món', MENU_CATEGORY_REORDERED: 'Đổi thứ tự nhóm món',
  MENU_ITEMS_BULK_UPDATED: 'Cập nhật hàng loạt món', MENU_ITEMS_IMPORTED: 'Nhập danh sách món',
  PRICE_LIST_ITEM_UPDATED: 'Cập nhật giá món', PRICE_LIST_ITEMS_BULK_UPDATED: 'Cập nhật hàng loạt giá món',
  PRICE_LIST_ITEMS_IMPORTED: 'Nhập bảng giá',
  USER_LOCKED: 'Khóa tài khoản', USER_UNLOCKED: 'Mở khóa tài khoản',
  USER_CREATED: 'Cấp tài khoản', USER_ROLE_CHANGED: 'Đổi quyền tài khoản', USER_PASSWORD_CHANGED: 'Đổi mật khẩu',
  FORECAST_SOURCES_CONFIRMED: 'Xác nhận nguồn kế hoạch mua',
  ORDER_VOIDED: 'Hủy đơn hàng', ORDER_PAY_LATER_AUTHORIZED: 'Cho phép thanh toán sau', ORDER_FULFILLMENT_CHANGED: 'Đổi hình thức phục vụ',
  ORDER_RETURN_COMPLETED: 'Hoàn tất trả hàng',
  TABLE_CREATED: 'Tạo bàn', TABLE_UPDATED: 'Cập nhật bàn', TABLE_TRANSFERRED: 'Chuyển bàn', TABLES_IMPORTED: 'Nhập danh sách bàn',
  CASHBOOK_ACTIVATED: 'Kích hoạt sổ quỹ', CASHBOOK_ACCOUNT_CREATED: 'Tạo tài khoản quỹ',
  CASHBOOK_CATEGORY_CREATED: 'Tạo nhóm thu chi', CASHBOOK_CATEGORY_UPDATED: 'Cập nhật nhóm thu chi',
  CASHBOOK_PARTY_CREATED: 'Tạo đối tượng thu chi', CASHBOOK_VOUCHER_CREATED: 'Lập phiếu thu chi',
  CASHBOOK_DRAWER_OPENED: 'Mở phiên két tiền mặt', CASHBOOK_DRAWER_CLOSED: 'Chốt phiên két tiền mặt',
  CASHBOOK_VOUCHER_CANCELLED: 'Hủy phiếu thu chi',
  INVENTORY_CHECK_CREATED: 'Lập phiếu kiểm kho', INVENTORY_CHECK_UPDATED: 'Cập nhật phiếu kiểm kho',
  INVENTORY_CHECK_BALANCED: 'Cân bằng tồn kho', INVENTORY_CHECK_CANCELLED: 'Hủy phiếu kiểm kho',
  INVENTORY_WASTE_CREATED: 'Lập phiếu hủy nguyên liệu', INVENTORY_WASTE_UPDATED: 'Cập nhật phiếu hủy nguyên liệu',
  INVENTORY_WASTE_COMPLETED: 'Hoàn tất phiếu hủy nguyên liệu', INVENTORY_WASTE_CANCELLED: 'Hủy phiếu hủy nguyên liệu',
  KITCHEN_WASTE_RECORDED: 'Ghi nhận hao hụt tại bếp',
  PURCHASE_RECEIPT_CREATED: 'Lập phiếu nhập hàng', PURCHASE_RECEIPT_UPDATED: 'Cập nhật phiếu nhập hàng',
  PURCHASE_RECEIPT_POSTED: 'Ghi sổ phiếu nhập hàng', PURCHASE_RECEIPT_CANCELLED: 'Hủy phiếu nhập hàng',
  PURCHASE_RETURN_CREATED: 'Lập phiếu trả nhà cung cấp', PURCHASE_RETURN_UPDATED: 'Cập nhật phiếu trả nhà cung cấp',
  PURCHASE_RETURN_CANCELLED: 'Hủy phiếu trả nhà cung cấp', PURCHASE_RETURN_POSTED: 'Ghi sổ phiếu trả nhà cung cấp',
  SUPPLIER_CREATED: 'Tạo nhà cung cấp', SUPPLIER_UPDATED: 'Cập nhật nhà cung cấp',
  SUPPLIERS_IMPORTED: 'Nhập danh sách nhà cung cấp', SUPPLIER_PAYMENT_REVERSED: 'Hoàn tác thanh toán nhà cung cấp',
  VOUCHER_CREATED: 'Tạo mã ưu đãi', VOUCHER_UPDATED: 'Cập nhật mã ưu đãi', VOUCHER_DELETED: 'Xóa mã ưu đãi',
  RESERVATION_CANCELLED_BY_CUSTOMER: 'Khách hủy đặt bàn',
  RESERVATION_CANCELLED_BY_RESTAURANT: 'Nhà hàng hủy đặt bàn',
  RESERVATION_CHECKED_IN: 'Ghi nhận khách đã đến', RESERVATION_RESCHEDULED: 'Đổi lịch đặt bàn',
  RESERVATION_MARKED_NO_SHOW: 'Ghi nhận khách không đến',
  RESERVATION_DEPOSIT_CONFIRMED: 'Xác nhận tiền cọc', RESERVATION_DEPOSIT_REFUNDED: 'Hoàn tiền cọc',
  RESERVATION_DEPOSIT_REJECTED: 'Từ chối xác nhận tiền cọc', RESERVATION_DEPOSIT_APPLIED_TO_ORDER: 'Áp dụng tiền cọc vào đơn',
  RESERVATION_ORDER_PAID_BY_DEPOSIT: 'Thanh toán đơn bằng tiền cọc',
  RESERVATION_ORDER_PAY_LATER_AUTHORIZED: 'Cho phép đơn đặt bàn thanh toán sau',
  RESERVATION_ORDER_PAYMENT_DECLARED: 'Khai báo đã thanh toán đơn đặt bàn',
  RESERVATION_ORDER_PREPAYMENT_CONFIRMED: 'Xác nhận thanh toán trước đơn đặt bàn',
  RESERVATION_ORDER_PREPAYMENT_REJECTED: 'Từ chối thanh toán trước đơn đặt bàn',
  ATTENDANCE_KIOSK_SESSION_CREATED: 'Cấp phiên chấm công', ATTENDANCE_KIOSK_SESSION_REVOKED: 'Thu hồi phiên chấm công',
  EMPLOYEE_CREATED: 'Tạo hồ sơ nhân viên', EMPLOYEE_UPDATED: 'Cập nhật hồ sơ nhân viên',
  EMPLOYEE_STATUS_CHANGED: 'Đổi trạng thái nhân viên', EMPLOYEE_AVATAR_UPLOADED: 'Tải ảnh nhân viên',
  EMPLOYEE_ATTENDANCE_MANUAL_CREATED: 'Ghi chấm công thủ công', EMPLOYEE_ATTENDANCE_SESSION_UPDATED: 'Điều chỉnh chấm công',
  EMPLOYEE_ATTENDANCE_ABSENCE_REVOKED: 'Thu hồi ghi nhận vắng mặt',
  EMPLOYEE_ATTENDANCE_POLICY_CREATED: 'Tạo chính sách chấm công',
  EMPLOYEE_COMPENSATION_CREATED: 'Thêm mức lương', EMPLOYEE_PAYROLL_CREATED: 'Tạo bảng lương',
  EMPLOYEE_PAYROLL_FINALIZED: 'Chốt bảng lương', EMPLOYEE_PAYROLL_CANCELLED: 'Hủy bảng lương',
  EMPLOYEE_PAYROLL_RECALCULATED: 'Tính lại bảng lương', EMPLOYEE_PAYROLL_PAYMENT_RECORDED: 'Ghi nhận trả lương',
  EMPLOYEE_PAYROLL_PAYMENT_REVERSED: 'Hoàn tác khoản trả lương',
  EMPLOYEE_PAYROLL_ADJUSTMENT_ADDED: 'Thêm điều chỉnh lương', EMPLOYEE_PAYROLL_ADJUSTMENT_REVERSED: 'Hoàn tác điều chỉnh lương',
  EMPLOYEE_PAYROLL_POLICY_CREATED: 'Tạo chính sách lương',
  EMPLOYEE_SCHEDULE_CREATED: 'Tạo lịch làm việc', EMPLOYEE_SCHEDULE_UPDATED: 'Cập nhật lịch làm việc',
  EMPLOYEE_SCHEDULE_AUTO_CAPPED: 'Giới hạn lịch làm việc tự động',
  EMPLOYEE_SCHEDULE_EXCEPTION_CREATED: 'Tạo ngoại lệ lịch làm việc',
  EMPLOYEE_SCHEDULE_IMPORT_COMMITTED: 'Nhập lịch làm việc',
  EMPLOYEE_WORK_SHIFT_CREATED: 'Tạo ca làm việc', EMPLOYEE_WORKWEEK_POLICY_CREATED: 'Tạo chính sách tuần làm việc',
  EMPLOYEE_HOLIDAY_CREATED: 'Tạo kỳ nghỉ', EMPLOYEE_HOLIDAY_ARCHIVED: 'Lưu trữ kỳ nghỉ',
  EMPLOYEE_DEPARTMENT_CREATED: 'Tạo bộ phận', EMPLOYEE_DEPARTMENT_UPDATED: 'Cập nhật bộ phận',
  EMPLOYEE_JOB_TITLE_CREATED: 'Tạo chức danh', EMPLOYEE_JOB_TITLE_UPDATED: 'Cập nhật chức danh',
  EMPLOYEE_COMMISSION_ENTRY_CREATED: 'Ghi nhận hoa hồng', EMPLOYEE_COMMISSION_ISSUE_RETRIED: 'Thử ghi nhận lại hoa hồng',
  EMPLOYEE_COMMISSION_REASSIGNED: 'Đổi nhân viên hưởng hoa hồng',
  EMPLOYEE_COMMISSION_SALE_BASIS_CREATED: 'Ghi nhận cơ sở tính hoa hồng',
  DELIVERY_PARTNER_CREATED: 'Tạo đối tác giao hàng', DELIVERY_PARTNER_UPDATED: 'Cập nhật đối tác giao hàng',
  DELIVERY_PARTNERS_IMPORTED: 'Nhập danh sách đối tác giao hàng',
  CUSTOMER_CREATED: 'Tạo hồ sơ khách hàng', CUSTOMER_GROUP_CREATED: 'Tạo nhóm khách hàng'
};

const targetLabels: Readonly<Record<string, string>> = {
  User: 'Tài khoản', Order: 'Đơn hàng', OrderItem: 'Dòng món', OrderReturn: 'Phiếu trả hàng',
  Reservation: 'Đặt bàn', DiningTable: 'Bàn', MenuItem: 'Món ăn', MenuCategory: 'Nhóm món',
  Ingredient: 'Nguyên liệu', PurchaseReceipt: 'Phiếu nhập hàng', PurchaseReturn: 'Phiếu trả nhà cung cấp',
  InventoryCheck: 'Phiếu kiểm kho', InventoryWaste: 'Phiếu hủy nguyên liệu',
  Employee: 'Nhân viên', EmployeeAttendanceSession: 'Phiên chấm công', EmployeePayrollBatch: 'Bảng lương',
  EmployeePayrollPayment: 'Khoản trả lương', FinancialAccount: 'Tài khoản quỹ', CashVoucher: 'Phiếu thu chi', CashDrawerShift: 'Phiên két tiền mặt',
  Supplier: 'Nhà cung cấp', Voucher: 'Mã ưu đãi', Customer: 'Khách hàng'
};

const roleLabels: Readonly<Record<string, string>> = {
  ADMIN: 'Quản trị viên', CASHIER: 'Thu ngân', KITCHEN: 'Nhân viên bếp', CUSTOMER: 'Khách hàng'
};
const ownLabel = (dictionary: Readonly<Record<string, string>>, key: string) =>
  Object.prototype.hasOwnProperty.call(dictionary, key) ? dictionary[key] : undefined;
const safeText = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 500) : '';
const roleSnapshot = (log: JournalEntry) => {
  const role = safeText(log.metadata?.actorRole);
  return role ? ownLabel(roleLabels, role) : undefined;
};

export function auditActionTitle(action: string): string {
  return ownLabel(actionLabels, action) ?? 'Thao tác chưa có mô tả';
}

export function auditActorLabel(log: JournalEntry): string {
  const actorId = log.actorId == null ? '' : ' #' + log.actorId;
  const name = safeText(log.actorName);
  const role = roleSnapshot(log);
  return (name ? name + actorId : actorId ? 'Tài khoản' + actorId : 'Không ghi nhận') + (role ? ' · ' + role : '');
}

export function auditTargetLabel(log: JournalEntry): string {
  const type = safeText(log.targetType);
  const label = ownLabel(targetLabels, type) ?? (type || 'Không ghi nhận');
  return log.targetId == null ? label : label + ' #' + log.targetId;
}

const exactTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23',
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit'
});

export function auditTimestamp(dateIso: string): string {
  const date = new Date(dateIso);
  return Number.isNaN(date.getTime()) ? 'Không rõ thời gian' : exactTime.format(date) + ' (UTC+7)';
}

// Only display operational notes for events we know actually store a reason.
// Do not render raw payloads, snapshots, references, or credentials on unknown events.
const reasonActions = new Set([
  'ORDER_VOIDED', 'ORDER_PAY_LATER_AUTHORIZED', 'ORDER_FULFILLMENT_CHANGED', 'RESERVATION_ORDER_PAY_LATER_AUTHORIZED',
  'RESERVATION_ORDER_PREPAYMENT_REJECTED', 'RESERVATION_DEPOSIT_REJECTED',
  'RESERVATION_CANCELLED_BY_RESTAURANT', 'RESERVATION_CANCELLED_BY_CUSTOMER',
  'CASHBOOK_DRAWER_CLOSED', 'INVENTORY_WASTE_CANCELLED', 'EMPLOYEE_ATTENDANCE_MANUAL_CREATED',
  'EMPLOYEE_ATTENDANCE_SESSION_UPDATED', 'EMPLOYEE_ATTENDANCE_ABSENCE_REVOKED'
]);

export function auditReason(log: JournalEntry): string | undefined {
  return reasonActions.has(log.action) ? safeText(log.metadata?.reason) || undefined : undefined;
}
