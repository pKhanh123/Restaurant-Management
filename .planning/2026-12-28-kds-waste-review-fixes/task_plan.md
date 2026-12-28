# Kế hoạch sửa ghi nhận hao hụt tại Bếp

## Goal

Xử lý các phát hiện từ Ponytail về nhập số lượng, tồn kho, nhật ký và độ phủ test của ghi nhận hao hụt KDS. Mỗi nhóm thay đổi có commit riêng trên nhánh `codex/kds-waste-review-fixes-20261228`.

## Next Step

Khi nhánh được đưa lên GitHub, kiểm tra CI trên commit bàn giao.

## Current Phase

Giai đoạn 5 đã hoàn tất bàn giao local.

## Phases

### Phase 1: Xác định yêu cầu
- [x] Đối chiếu phát hiện Ponytail với KDS, API kho, BOM và test.
- [x] Đọc quy ước repository và xác định phạm vi dữ liệu test độc lập.

**Status:** complete

### Phase 2: Chuẩn bị bàn giao
- [x] Tạo worktree từ `551100f`, ghi task và kế hoạch có tiêu chí nghiệm thu.
- [x] Xác định baseline theo đúng nhóm file đã được rà soát.

**Status:** complete

### Phase 3: Triển khai các nhóm sửa
- [x] Commit baseline tính năng hao hụt đang có trong bản làm việc gốc.
- [x] `1.500` gửi 1500, `1,5` gửi 1.5. Từ chối dấu phân nhóm sai và giữ quy tắc nhất quán với số tồn hiển thị.
- [x] Quyết theo tồn mới nhất ở backend. Có test nhập kho từ 5 lên 10 khi form đang mở rồi ghi hao hụt 8.
- [x] Tồn còn lại trong ngưỡng sai số về 0 và cảnh báo báo hết. Sai số vượt ngưỡng vẫn bị từ chối.
- [x] Ép lỗi ghi audit, xác minh tồn và giao dịch được hoàn tác và không phát cảnh báo.
- [x] Playwright đối chiếu đủ bốn dòng BOM. KDS dùng cùng hàm chuẩn hóa tìm kiếm với POS.

**Status:** complete

### Phase 4: Kiểm chứng
- [x] Typecheck backend/frontend, lint, test frontend và kiểm tra diff.
- [x] Chạy suite MySQL trên instance test riêng.
- [x] Chạy Playwright desktop/mobile cho hao hụt trên instance test riêng.

**Status:** complete

### Phase 5: Bàn giao
- [x] Ghi commit, kết quả thực tế và phần còn mở vào TASKS.md và progress.md.
- [x] Kiểm tra trạng thái worktree riêng và bản làm việc gốc.

**Status:** complete

## Decisions Made

- Nhánh riêng mang baseline tính năng từ đúng tám file mã/test đang làm dở. TASKS.md và kế hoạch khác trong thư mục gốc vẫn để tại chỗ.
- Số lượng dùng quy ước Việt Nam. Dấu chấm chỉ phân nhóm nghìn theo nhóm ba chữ số, dấu phẩy phân cách phần lẻ. Ví dụ `1.500,25`.
- Tồn hiển thị trong form là giá trị tham khảo. API quyết định trong giao dịch sau khi khóa dòng nguyên liệu.
- Kiểm thử chỉ tạo dữ liệu mẫu trên database test độc lập bind loopback.

## Errors Encountered

| Vấn đề | Xử lý |
|---|---|
| Bản làm việc gốc có thay đổi cùng các file cần sửa | Tạo worktree theo script repository và chọn đúng các file baseline. |

| Lượt MySQL đầu hết 30 giây khi seed | Dùng instance test đã xác minh, điều chỉnh flush test và chạy lại với hook timeout 90 giây. |