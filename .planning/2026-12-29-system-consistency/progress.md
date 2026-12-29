# Tiến độ

- Đã nhận ủy quyền nghiên cứu, triển khai F01–F11, commit và push nhánh hiện tại.
- Đọc hướng dẫn repo, kiến trúc, review và plan dự báo hiện có; kiểm phạm vi caller và chuẩn bị MySQL test riêng.
- Đã triển khai bước đầu inventory admission, hủy/hoàn, kiểm hạn, tài khoản, UI và native export; không đổi dữ liệu vận hành.
- MySQL loopback 3321, schema consistency_test: 44 migrations. Mục tiêu 17/17 test mới/hủy đơn đạt.
- Mốc typecheck trước kết nối dự báo đạt; chạy lại sau các đợt tiếp theo.
- Hai lần initialize MySQL gặp đường dẫn tương đối/Unicode; chuyển data dir ASCII trong .codex/tmp. Start-Process cần WorkingDirectory ASCII.
- Kiểm đầu 193 ca có 2 kỳ vọng hủy khi đang làm chưa truyền quyết định kho; đã sửa test theo guard mới và chạy lại đạt.

## Kiểm chứng bản bàn giao

- `npm run typecheck`: hai workspace đạt.
- `npm run lint`: 0 lỗi; 2 cảnh báo backend và 12 frontend có sẵn, không thêm dependency.
- `npm run build`: frontend web và backend đạt; build backend lặp sau chỉnh cuối đạt.
- `npm run test:frontend`: 116 tệp, 447/447 ca đạt, gồm helper native và Field.
- `npm run test:backend` trên source cuối: 173 tệp, 1.355/1.355 đạt (511,54 giây). Bao gồm chỉnh báo cáo giữ khoản thu gốc và kiểm lịch đóng cửa. Hồi quy báo cáo chọn lọc trước đó 322/322 đạt.
- Playwright các luồng hệ thống mới, thu ngân–bếp và đổi hình thức phục vụ: 10/10 desktop/mobile đạt. Hai ca hoàn tiền chạy thêm sau khi chờ modal đóng: 2/2 đạt; đã xem ảnh success và mã phiếu hoàn. Ảnh/trace/log local trong thư mục bị Git ignore, không chứa dữ liệu khách thật.
- Lỗi fixture ban đầu: API chi tiết hóa đơn bọc trong `data.invoice`; đã sửa test. Màn cấp tài khoản lặp cần qua trang sau; test đã xử lý phân trang.
- Rà cuối các caller: xóa quyết định nhập lại/hao hụt khi mở đơn khác, tránh dùng lại lựa chọn từ đơn trước.
- MySQL 8.4 tách biệt loopback 3321: consistency_test, consistency_feature_test và crispy_consistency_test; 44 migrations. Không reset/migrate DB dev/demo/production.
- Chưa thử Android/iOS thật, chưa đánh giá forecast bằng doanh số thật, chưa kiểm hạ tầng proxy production.
- GitHub connector chưa được kết nối; Git CLI và REST public API vẫn hoạt động. Python trust store gặp chứng chỉ hết hạn, chuyển PowerShell HTTPS tiêu chuẩn, không tắt xác minh TLS.
- Remote có hai push URL: chỉ phát hành bằng URL pKhanh123 tường minh. Upstream không lệch tại lần fetch trước commit; CI sẽ được đọc sau push.

## CI và sửa bố cục phát hiện từ xa

- Đã push commit `e408320` tới đúng repo/nhánh, xác nhận SHA bằng ls-remote, working tree sạch trước sửa CI.
- [CI 52578581690](https://github.com/pKhanh123/Restaurant-Management/actions/runs/52578581690): typecheck/lint/backend/frontend và Playwright mở rộng xanh; Playwright chuẩn 170/172 đạt. Hai ca cùng thất bại ở 320×490: tab Tài khoản mới khiến điều hướng Nhân viên xuống nhiều hàng, che nút thêm ngày nghỉ.
- Đã tải artifact có trace và đọc log/ảnh lỗi. Sửa gốc bằng thanh tab cuộn ngang theo mẫu ReportsWorkspace, giữ vùng nội dung; thêm kiểm chứng form tài khoản vào suite bố cục hiện có, không force click hoặc tăng timeout để che lỗi.
- Frontend 447/447, typecheck và build sau sửa đạt; lint 0 lỗi, 12 cảnh báo frontend cũ. Playwright bố cục và các luồng mới chạy lại 10/10 đạt; đã xem ảnh form ngày nghỉ ở 320×490, nút Lưu/Bỏ qua đều nằm trong màn hình. CI trên commit bổ sung được kiểm sau push.
