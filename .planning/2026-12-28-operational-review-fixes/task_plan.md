# Kế hoạch sửa luồng vận hành

## Goal
Sửa sáu phát hiện Ponytail về thanh toán, bản nháp, tìm hóa đơn, chốt két, dung sai số lượng và định dạng thời gian. Commit và push một nhánh nối tiếp bản sửa hao hụt đã kiểm chứng.

## Next Step
Đối chiếu CI GitHub trên commit bàn giao sau khi push.

## Current Phase
Bàn giao trên nhánh codex/operational-review-fixes-20261228 từ 3ac23d1.

## Phases

### Phase 1: Phạm vi và chuẩn bị
- [x] Xác định các điểm vào và chọn worktree riêng.

**Status:** complete

### Phase 2: Sửa giao dịch và dữ liệu giao diện
- [x] POS và Bàn gửi số đã hiển thị, gặp 409 thì đọc lại và yêu cầu thao tác xác nhận mới.
- [x] Bản nháp giữ dữ liệu khi cấu hình tải lại, tài khoản và danh mục được xác thực lại.
- [x] Danh sách hóa đơn chỉ nhận phản hồi của truy vấn mới nhất.

**Status:** complete

### Phase 3: Sửa và bổ sung hồi quy
- [x] Chốt két với số dự kiến cũ trả 409, phiên giữ trạng thái OPEN.
- [x] Nhận 0,1 + 0,2 cho đơn 0,3 hợp lệ; 0,3001 vẫn bị từ chối.
- [x] Dự báo, bản xem trước mua và Báo cáo cuối ngày dùng chung định dạng thời gian.

**Status:** complete

### Phase 4: Kiểm chứng
- [x] Chạy typecheck, lint, Vitest và Playwright theo phạm vi có thay đổi.
- [x] Đối chiếu diff, dữ liệu test và bản làm việc gốc.

**Status:** complete

### Phase 5: Bàn giao
- [x] Ghi kết quả kiểm chứng local vào TASKS.md và tiến độ.
- [ ] Xác minh trạng thái CI từ xa sau khi push.

**Status:** in_progress

## Quyết định
- Giữ các commit hao hụt đã push trong lịch sử nhánh mới.
- Chỉ thử nghiệm với schema test cục bộ và fixture kiểm thử.

## Lỗi gặp
- Lượt Playwright đầu bị thiếu kích hoạt quỹ do tùy chọn seed và đọc nhầm envelope tạo món trong fixture. Đã điều chỉnh và chạy lại; giữ trace của lượt đầu.
