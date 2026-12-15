# Progress Log

## Session: 2026-12-15

### Current Status
- **Phase:** 1 - Requirements & Discovery
- **Started:** 2026-12-15

### Actions Taken
-

### Test Results
| Test | Expected | Actual | Status |
|------|----------|--------|--------|

### Errors
| Error | Resolution |
|-------|------------|

## Kết quả nghiệm thu 15/12/2026

- Nguồn tên `E2E-fe7fb62b`: fixture Playwright trước đó dùng cùng chuỗi làm SKU và tên. Tìm thấy đúng bản ghi đó và 16 tên kỹ thuật trong schema test tay cũ. Không xóa hay đổi tên lịch sử cũ. Fixture mới dùng SKU riêng và tên món dễ đọc.
- Preview mới `http://127.0.0.1:4015/local-preview` dùng schema manual riêng, 28 món có tên dễ đọc và **0** tên E2E/FSM. Bản cũ cổng 4000 và dữ liệu đang thao tác được giữ nguyên.
- Mẫu `CRISPY-20261215-2606`: 5 phần ban đầu, 2 phần hủy, 3 phần phục vụ; một lần thu 64.800 VND. Tải và đọc XLSX qua UI cho đủ Bán hàng, Thu chi, Hàng hóa, Hủy món, Tổng hợp; đã khớp các giá trị số trong file. Nhật ký hiển thị thao tác khóa và mở tài khoản mẫu bằng tiếng Việt.
- Backend mục tiêu 85/85; scoped UI báo cáo 42/42, FE Nhật ký 4/4 và BE audit service 2/2. Playwright **2/2** (desktop và viewport mobile), mỗi lượt tải 5 file XLSX và kiểm tra Nhật ký/danh mục. Backend/frontend typecheck và build web đạt; không phải kiểm thử app native.
- Phiên bản này không mở thêm hạng mục báo cáo đang khóa, không thay đổi dữ liệu thật, không push/merge/deploy. Để test: đăng nhập Quản trị → Báo cáo cuối ngày → chọn hạng mục → Xem báo cáo → Xuất XLSX; quản trị → Nhật ký → Tài khoản.
