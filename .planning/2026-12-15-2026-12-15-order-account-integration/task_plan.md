# Crispy Bite: kế hoạch kiểm thử tích hợp local

## Mục tiêu và phạm vi

Một bản chạy duy nhất có trạng thái đơn `9f0a83b`, hủy một phần món `699c068` và khóa/mở tài khoản `75a3fdd` + `4dcffaf`. Kiểm tra đơn, bếp, bàn, doanh số và quyền phiên có khớp khi các tính năng xảy ra cùng ca hay không. Không triển khai, không push, không merge hoặc đổi các nhánh nguồn; không dùng dữ liệu hay cổng production. Không nối dự báo doanh số vận hành trong đợt này.

## Thiết kế thử nghiệm

Chạy kiểm thử từng nhánh chỉ giữ vai trò đối chứng, không thay cho bản kết hợp. Dùng detached worktree lấy trạng thái đơn làm nền; áp riêng các commit còn thiếu, xử lý xung đột ngay tại điểm giao. Không làm thử trên checkout đang có thay đổi. Dùng server localhost, hai schema MySQL test riêng, seed giả, bộ tài khoản độc lập (Admin, Thu ngân A/B, Bếp A/B, Khách QR). Cổng riêng và biến môi trường phải được kiểm tra trước migration hoặc seed. Chạy tách lượt có DB dùng chung, không để fixture đè nhau.

### Phase 1: Chốt đầu vào
**Status:** complete
- [x] Xác nhận ba đầu nhánh và tổ tiên chung trên Git local.
- [x] Tạo detached worktree từ commit trạng thái đơn, giữ nguyên checkout người dùng.

### Phase 2: Tạo bản kết hợp
**Status:** complete
- [x] Áp lần lượt bản hủy món, backend khóa/thu hồi phiên, giao diện khóa/mở; ghi hash kết quả.
- [x] Rà các điểm giao: cập nhật giao diện sau sự kiện Socket.IO, không phát dữ liệu nhân viên cho phòng QR, kiểm tra lại phiên và vai trò ở API, quy tắc hủy theo trạng thái, quyền Bếp, nguồn trạng thái bàn.
- [x] Tạo hoặc xác minh schema dành riêng cho lượt này; sinh Prisma Client, áp migration và nạp dữ liệu mẫu. Kiểm tra migrate lại trên schema đã có dữ liệu thử nghiệm nếu chưa có bằng chứng nâng cấp.
- [x] Chạy kiểm tra kiểu, build và smoke; dừng trước test nếu trỏ nhầm host/schema hoặc migration thất bại.

### Phase 3: Hồi quy trên cùng bản build
**Status:** complete
- [x] Chạy bộ frontend, backend tập trung vào auth, orders/QR/bàn, báo cáo; không cộng số ca giữa các lượt trùng nhau.
- [x] Chạy các Playwright sẵn có: account-lock, order-state-axes, pos-partial-cancel, QR/reservation/payment nếu môi trường hỗ trợ. Desktop Chrome và viewport mobile; không gọi viewport mobile là thiết bị thật.

### Phase 4: Ca kết hợp mới và đối soát
**Status:** complete
- [x] P0 C01: Thu ngân A tạo 5 phần, hủy 2 trước khi Bếp chế biến. Admin khóa A khi đang mở POS. Thu ngân B tiếp quản, thu đúng tiền cho 3 phần. Bếp thấy 3 phần và xử lý; bàn chỉ rời trạng thái có khách khi đã thu và phục vụ xong. Báo cáo hóa đơn ghi tiền đúng một lần; hàng hóa ghi 3 phần; nhật ký có đúng 2 phần hủy.
- [x] P0 C02: Khóa Bếp A khi đơn đang chế biến. Phiên A mất quyền tác nghiệp, Bếp B vẫn nhận trạng thái và phục vụ. Nếu phục vụ trước khi thu thì POS vẫn thấy khoản phải thu. Mở khóa A không làm sống lại phiên cũ; đăng nhập mới mới dùng được theo đúng role.
- [x] P0 C03: Đơn QR trả trước không vào KDS khi chưa đủ điều kiện, xác nhận thanh toán vẫn để chờ bếp. Nếu đang chờ xác nhận, không tự hủy. Khách chỉ thấy công khai, không nhận bản ghi nội bộ. Kiểm tra trường hợp trả sau hợp lệ.
- [x] P0 C04: Khi việc thu tiền và hủy phần xảy ra sát nhau, kết quả phải tương ứng một thứ tự hợp lệ: nếu hủy trước thì thu theo số lượng mới; nếu đã thu hoặc đã vào bếp thì không thay đổi số lượng bằng luồng hủy này. Không có hóa đơn lệch tổng, hủy trùng, hoặc đổi sai trạng thái bàn. Backend dùng dữ liệu riêng cho từng ca.
- [x] P1 C05: Thu trước ở cuối ngày Việt Nam, phục vụ sau nửa đêm. Hóa đơn theo paidAt, món theo completedAt, thu chi theo giao dịch. Chụp đối soát theo mã đơn/fixture, không dựa tổng cộng seed.
- [x] P1 C06: Tải lại từng màn hình và đăng nhập lại; POS, KDS và dữ liệu lưu phải khớp. Kiểm tra người dùng khác và đơn khác không ảnh hưởng; giao diện treo không được tính là dấu hiệu thu hồi phiên duy nhất.

### Phase 5: Chốt và bàn giao
**Status:** complete
- [x] Ghi từng ca PASS / FAIL / BLOCKED / NOT RUN, lệnh chạy, hash bản thử, loại schema, số ca và bằng chứng có thể mở lại.
- [x] So sánh ba ref nguồn và checkout gốc với lúc bắt đầu. Không đổi remote hoặc chạm dữ liệu thật. Nếu phải sửa lỗi tích hợp chỉ giữ ở worktree test, không đưa ngược vào nhánh nguồn.
- [x] Chỉ kết luận sẵn sàng nếu mọi P0 đạt và không còn lỗi tính tiền, sai quyền hoặc sai dữ liệu. P1 chưa chạy phải tách riêng, không suy diễn. Nếu lỗi chỉ do môi trường, ghi BLOCKED thay vì FAIL.

## Xử lý lỗi

Lỗi build/migration: dừng, ghi log đã lọc bí mật. Lỗi kiểm thử: phân biệt fixture, môi trường và lỗi sản phẩm; xác minh trên đúng commit rồi chạy lại ca liên quan. Không làm xanh bằng cách bỏ assertion, thêm retry hoặc đổi tiêu chí nghiệp vụ. Không công bố URL chứa mật khẩu, token, hoặc dữ liệu của người dùng.

## Next Step

Nếu quyết định tích hợp chính thức, yêu cầu phê duyệt riêng và chạy lại suite trên đúng nhánh đích.

## Runbook tái lập

1. Dùng Windows + Node 24, dependency đã cài theo lockfile. Tạo bản thử ở worktree riêng; lấy `9f0a83b` làm nền. Áp ba commit còn thiếu theo thứ tự trên hoặc checkout snapshot kiểm thử local được bàn giao. Không áp vào nhánh làm việc.
2. Chuẩn bị MySQL local sandbox; dùng URL localhost có schema `crispy_bite_dot_integration_api_test` và `crispy_bite_dot_integration_browser_test`. Tuyệt đối không lấy `.env` vận hành; dùng JWT test và tài khoản mẫu. Dành schema `crispy_bite_dot_integration_upgrade_test` cho bước mô phỏng nâng cấp, không chạy test phá dữ liệu trên schema khác.
3. Từ `backend/`: sinh Prisma Client, chạy `prisma migrate deploy` riêng cho hai schema, build, seed schema browser. Với API đặt `NODE_ENV=test` và cấu hình `TEST_DATABASE_URL` chỉ tới API schema, khác `DATABASE_URL` placeholder; chạy Vitest tuần tự. Với web build dùng `expo export --platform web`.
4. Playwright dùng server thật trên cổng test, `NODE_ENV=development` để phục vụ static, `DATABASE_URL` và `TEST_DATABASE_URL` cùng trỏ browser schema được bảo vệ; bật `PLAYWRIGHT_INTEGRATION_TEST=1`, `PLAYWRIGHT_ORDER_FSM_TEST=1`, `PLAYWRIGHT_ACCOUNT_LOCK_TEST=1`, `PLAYWRIGHT_CHANNEL=chrome`. Chạy `playwright test e2e/pos-partial-cancel.spec.ts e2e/order-state-axes.spec.ts e2e/account-lock.spec.ts e2e/qr-reservation-payment-flow.spec.ts` với `PLAYWRIGHT_BASE_URL` là localhost và `PORT` tương ứng. Để workers = 1 và không chạy các suite mutation cùng một schema song song.
5. Các lệnh kết quả phải giữ số lần chạy, exit code, commit hoặc diff, fixture, và tên ca lỗi. Nếu A/B so sánh giữa các nhánh, dùng schema khác hoặc seed lại schema test; không dùng bản test làm bản phát hành.

## Giới hạn

Không thử app native trên thiết bị thật, Socket.IO nhiều instance hoặc luồng triển khai production. Tính năng dự báo vẫn không nối dữ liệu bán thật. Khi đưa về nhánh chính thức về sau, phải chạy lại bộ hồi quy và xác nhận có phê duyệt riêng.
