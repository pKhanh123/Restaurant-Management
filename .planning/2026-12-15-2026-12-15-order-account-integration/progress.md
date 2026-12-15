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

- Confirmed source refs and created detached worktree. No combined tests run yet.

## Bằng chứng đã có

- Detached từ `9f0a83b`; candidate `c215995` chứa phiên bản áp lại của `699c068`, `75a3fdd`, `4dcffaf`. Không sửa ref nhánh gốc.
- Xung đột trình bày POS: giữ importer form hủy + quy tắc trạng thái đơn; dùng một lần đồng bộ bàn với kiểm tra timestamp. Xung đột Socket.IO: giữ xác thực phiên và ngắt theo tài khoản, đồng thời giữ room staff riêng. TASKS giữ hai nhóm nghiệm thu. Cấu hình Playwright dùng chung URL health.
- MySQL sandbox cũ không xác thực lại được trong lượt này; không sửa kho cũ, dùng MySQL localhost mới. Prisma sinh client riêng, 37 migration cho hai schema test. Backend build, frontend typecheck và Expo web export đạt.
- Full frontend: 347/347 (94 file). Backend mục tiêu: 108/108 (10 file). Lượt biên: 11/11 (2 file, chồng lặp; không cộng tổng) bao gồm C04 và C05.
- Hai lượt trình duyệt đầu tìm ra assertion dùng sai ký tự số lượng sau khi ticket chuyển sang có nhãn đã thanh toán, và guard QR chỉ nhận schema cũ. Chỉnh test để khớp số lượng thật và chỉ cho phép schema mới khi opt-in + loopback; không bỏ assertion.

## Kết quả nghiệm thu 15/12/2026

| Ca | Trạng thái | Bằng chứng |
| --- | --- | --- |
| C01 | PASS | Playwright hai layout: hủy 2/5; khóa Thu ngân A; B thu theo 3 phần; đúng một giao dịch; báo cáo đối chiếu tiền và số món. |
| C02 | PASS | Khóa Bếp A ở PREPARING, Bếp B hoàn tất, A không dùng lại phiên cũ sau mở khóa; ca phục vụ trước/thu sau xác minh riêng trên cùng bản. |
| C03 | PASS | Playwright QR trả trước hai layout; backend 9/9 QR/reservation gồm trả sau và không tự hủy giao dịch chờ xác nhận; test phòng công khai không nhận sự kiện staff. |
| C04 | PASS | MySQL chạy ba lần cặp thu/hủy đồng thời; không lệch tổng, không trùng thu/audit. |
| C05 | PASS | MySQL: trả tiền 23:59:59 và phục vụ 00:00 giờ VN, kiểm tra đủ Sales/Goods/Cashflow qua hai ngày. |
| C06 | PASS phạm vi web | KDS tải lại còn đúng 3 phần/trạng thái đã thanh toán; đăng nhập mới POS/KDS sau mở khóa; API và báo cáo khớp; đối chứng tài khoản khác không bị thu hồi. Không đại diện app native hoặc nhiều instance. |

- Chrome Playwright lượt cuối: **10/10, 48.1s**, desktop và viewport mobile. Không phải thiết bị di động thật.
- Frontend Vitest **347/347**. Hồi quy backend ban đầu **108/108**, ca biên **11/11** (có trùng với 108). Nhóm bổ sung **35/35 qua hai lượt**: 28/28 các nhóm QR, Socket.IO và forecast; 7/7 nhóm bàn chạy lại sau khi cập nhật mock.
- Ba bất nhất của test cũ: QR từng mong timeout hủy đơn đã khai báo chuyển khoản, nay phải giữ ở trạng thái chờ đối soát; hai ca mock bàn chưa mô phỏng phép đọc bảng và timestamp từ Prisma. Đã cập nhật test theo quy tắc chốt, không thay hành vi production để làm test xanh.
- Kiểm tra nâng cấp schema: dựng 36 migration, tạo tài khoản giả cũ, rồi áp migration thứ 37. Tên/role còn nguyên, tài khoản mặc định chưa khóa và version phiên bằng 0.
- Ba ref nhánh nguồn không đổi. Checkout gốc vẫn giữ TASKS.md và thư mục rà soát đã có; không push, merge, triển khai, hay đọc database thật.
