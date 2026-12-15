# Báo cáo, Nhật ký và tên món — kế hoạch local

Mục tiêu: mỗi hạng mục có file XLSX dùng được ngay; Nhật ký đọc được ai làm gì, khi nào và tác động gì; bản test tay chỉ có danh mục mẫu dễ hiểu. Giữ dữ liệu đang test dưới port 4000 và lịch sử món; không push, reset, xóa hay dùng production.

### Phase 1: Xác minh
**Status:** complete
- [x] Mốc e25fbd4; worktree sửa riêng. Hai ca Playwright dùng mã E2E/FSM làm cả SKU lẫn tên. MySQL browser mẫu còn 16 tên tương tự, trong đó có E2E-fe7fb62b đúng như báo.
- [x] Chỉ xuất định dạng được ứng dụng hỗ trợ. Không coi sáu mục báo cáo khóa từ backlog là đã bật chỉ nhờ đợt chuẩn hóa này.

### Phase 2: Xuất theo từng hạng mục
**Status:** complete
- [x] Báo cáo Bán hàng, Hàng hóa, Thu chi, Hủy món và Tổng hợp: cột riêng, tiêu đề dễ đọc; số tiền, số lượng, thời gian có ý nghĩa; chi tiết và tổng đối chiếu được, không JSON thô. Giữ đủ toàn bộ các dòng khớp bộ lọc và dữ liệu trống vẫn có tiêu đề. Giữ tách nguồn nghiệp vụ và UTC+7.
- [x] Kiểm tra file với số liệu mẫu, bộ lọc, vượt một trang và trường hợp không có dữ liệu; không thay báo cáo tài chính thành chỉ số giả.

### Phase 3: Chuẩn hóa Nhật ký
**Status:** complete
- [x] Hiển thị loại thao tác, người thực hiện, đối tượng, thời gian local và diễn giải/lý do khi có; giữ mã/kết quả thật và fallback khi bản ghi cũ thiếu trường. Không bịa dữ liệu, không viết lại lịch sử hay đổ metadata nhạy cảm lên màn hình.
- [x] Kiểm thử dữ liệu phổ biến, tự động, không rõ người ghi, và bản ghi cũ/không hỗ trợ.

### Phase 4: Tên món, nghiệm thu và bàn giao
**Status:** complete
- [x] Test dùng SKU riêng, tên hiển thị có nghĩa. Tạo database test tay mới tách từ seed chuẩn; xác minh không còn tên mẫu E2E/FSM trong catalog. Không xóa hay đổi tên hồi tố trong database đang có thao tác.
- [x] Kiểm tra build, hồi quy, tải XLSX và cách đọc Nhật ký trên bản mới nếu môi trường cho phép; ghi kết quả và địa chỉ test. Không chuyển bản người dùng đang mở cho đến khi có URL khác đã kiểm chứng.

## Next Step
Duyệt bản mới tại localhost:4015; bản đang chạy ở cổng 4000 không đổi.
