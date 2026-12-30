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

## Tiếp tục: nâng schema local và kiểm kê nghiệm thu

- User cho phép tiếp tục áp dụng migration và nghiệm thu. CI cuối của source `92ba084` đã xác minh success ở cả 3 job: [52581158388](https://github.com/pKhanh123/Restaurant-Management/actions/runs/52581158388).
- Đích thực tế là MySQL 8.4.11 `127.0.0.1:3306/crispy_bite_dev`, không có backend đang chạy lúc kiểm tra. Đích thiếu 8 migration (5 nền + 3 mới), không chỉ 3.
- Backup đầy đủ trước thay đổi tại `C:/Users/admin/.codex/backups/restaurant-management/2026-12-30T00-34-39-022Z/before-migration.sql`, 345.289 byte; ACL chỉ tài khoản hiện tại. Manifest và SHA-256 giữ cùng thư mục riêng. Không đưa dữ liệu hoặc thông tin kết nối vào Git.
- Đã phục hồi backup vào `rollout_clone_test` trên MySQL test loopback 3321 rồi migrate deploy thử. Kết quả: 44 migration, số bản ghi của 78 bảng cũ không đổi (ngoài lịch sử migration), không có marker nguyên liệu thiếu chứng từ xuất gốc.
- Sau rehearsal đạt, đã migrate deploy đúng DB local: đủ 44 migration, cùng các kiểm tra bảo toàn bản ghi đạt. Không reset, seed lại hoặc sửa dữ liệu để tạo kết quả dự báo.
- Generate Prisma Client và build backend đạt. Bảy API GET trong process smoke đều 200: health, menu, auth/me, accounts, planning-sources, procurement-preview và báo cáo SALES ngày hiện tại. Đây là kiểm API đọc, không khẳng định backend đã được khởi chạy thường trực.
- User xác nhận 28 đơn local là dữ liệu mẫu/thử. Không đánh giá sai số như doanh số thật; giữ planning snapshot chưa xác nhận và procurement blocked. Muốn xác nhận nguồn cần dữ liệu kinh doanh thật, lịch mở bán, hàng đang về và lead time được người phụ trách đối chiếu.
- Android SDK/ADB, Expo Go 54.0.8 và AVD Pixel_3a có sẵn; máy ảo boot thành công. Không có thiết bị vật lý kết nối.
- Bộ xét duyệt tự động chặn lệnh gộp tạo Admin thử/khởi động dịch vụ; đã bỏ tạo tài khoản. API riêng chỉ trên test DB có sẵn, loopback 4028, không scheduler đã chạy được và được dừng sau kiểm tra. Không sửa quyền/tài khoản DB local.
- Lệnh khởi động Expo Metro sau đó vẫn bị automatic review từ chối với `blocked by policy`, không có lý do chi tiết. Không thử cách khác để khởi động Metro; native tương tác còn blocked.
- Compile Android tĩnh đạt (Hermes bundle 7,93 MB), dùng public API của test fixture, không đóng gói bí mật. Không coi compile là nghiệm thu chia sẻ tệp/in PDF trên native hoặc thiết bị thật.
- Typecheck hai workspace sau generate/build đạt; diff check đạt. Đã dừng API test riêng, MySQL test 3321 và máy ảo do phiên này khởi động; MySQL local 3306 vẫn giữ nguyên. Chưa khởi chạy backend thường trực hoặc Metro. Chỉ cập nhật nhật ký/task, không sửa mã nguồn nghiệp vụ trong lượt này.
