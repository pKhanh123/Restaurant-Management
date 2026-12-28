# Crispy Bite | Hóa đơn, sổ quỹ và phiên két tiền mặt

**Mốc trước thay đổi:** `5a28496`, nhánh `codex/portable-operational-ui-20261215`. Bản triển khai local; không gộp nhánh, không push, không triển khai. Không dùng, seed hay migrate cơ sở dữ liệu nhà hàng hiện hữu.

## Task và tiêu chí chốt

- [x] Xác định khóa liên kết: loại nghiệp vụ + ID giao dịch bất biến. Hóa đơn bán và đặt bàn không phải cùng loại chứng từ. Số hóa đơn nhập tay, ghi chú và mã nguồn để đọc không dùng làm khóa nối.
- [x] Nối từ hóa đơn đến từng giao dịch (thành công, đang chờ, từ chối), áp cọc, hoàn bán và lịch sử cọc liên quan. Nối từ phiếu tự động/phiếu đảo đến đơn hoặc đặt bàn; cọc chỉ liên hệ những hóa đơn thực sự đã áp tiền của đặt bàn đó.
- [x] Dùng cùng nguồn chứng từ cho số tiền đã xác minh ở chi tiết, danh sách, tổng danh sách và xuất hóa đơn. Nếu trạng thái PAID lệch chứng từ thì để số còn phải thu **chưa xác định**, không tự gán khách nợ.
- [x] Đối soát chỉ đọc theo **ngày Việt Nam**; báo nguồn thiếu phiếu sau kích hoạt, phiếu sai tiền/quỹ/phương thức/chiều/trạng thái, phiếu thiếu nguồn hoặc có khóa mâu thuẫn. Không sửa ngầm, tạo phiếu bù hay gộp lịch sử bằng mã chữ. Hóa đơn cũ thiếu chứng từ được ghi nhận là chưa xác minh, không áp quy tắc thiếu phiếu hồi tố.
- [x] Cộng các hóa đơn **lập trong ngày đã chọn, tính tới thời điểm xem**; cảnh báo về giao dịch/phiếu theo **ngày phát sinh**. Hai phạm vi không đồng nhất với báo cáo dòng tiền trong ngày. Bỏ đơn hủy/vô hiệu khỏi số phải thu; hoàn bán không biến hóa đơn đã thanh toán thành công nợ mới.
- [x] Két tiền mặt: một phiên đang mở trên mỗi tài khoản tiền mặt; tồn đầu + tiền mặt vào − tiền mặt ra = tồn dự kiến. Chốt một lần, lưu tiền đếm, người xác nhận và lý do lệch; không cộng ngân hàng, ví, thẻ hoặc giao dịch áp cọc. Phiên đã chốt không thay đổi khi có phát sinh sau đó.
- [x] Tách quyền: Admin và Thu ngân đọc nghiệp vụ tài chính; Bếp và khách không đọc. Mở/đóng và xử lý ngoại lệ theo quyền, khóa và idempotency; không sửa số dư hay gán ca hồi tố.
- [x] Đã có test domain + API xuyên suốt; kiểm trên MySQL riêng bằng giao dịch mẫu, **không phát sinh khoản thu thực tế**.

## Demo ca 500.000₫

1. Mở phiên tiền mặt với 100.000₫ đầu két; xác nhận **200.000₫ cọc ngân hàng** ở đặt bàn.
2. Áp cọc cho hóa đơn 500.000₫, thu **300.000₫ ở POS bằng tiền mặt**. Hóa đơn có 500.000₫ đã có bằng chứng, gồm 200.000₫ áp cọc + 300.000₫ thu trực tiếp; không cộng lại phiếu thu cọc 200.000₫.
3. Từ khoản tiền mặt, mở phiếu thu và quay về đúng hóa đơn. Từ phiếu cọc, tra đúng đặt bàn và hóa đơn đã áp cọc. Phiếu nhập tay trùng mã không mở hóa đơn bán.
4. Mở Đối soát, chọn ngày lập hóa đơn: còn phải thu 0₫; nếu chứng từ sai, xem chênh lệch, không tự bù phiếu. Trong phiên tiền mặt, chỉ thấy 300.000₫ tiền vào, két dự kiến 400.000₫.
5. Đếm 395.000₫ phải ghi lý do lệch −5.000₫. Giao dịch phát sinh sau khi kết thúc không sửa kết quả đã chốt.

## Ghi chú trước khi bật tại nhà hàng

- Chuẩn bị **bản sao lưu và bản khôi phục thử** trước khi áp migration bổ sung `20261224113000_cash_drawer_shifts` vào DB thật. Không chạy seed; không tự áp migration lên DB Windows hiện tại. Triển khai frontend, backend và Prisma Client tương ứng cùng phiên bản.
- Phiếu tiền mặt không thuộc khoảng thời gian có phiên vẫn là phiếu sổ quỹ hợp lệ nhưng **không gán phiên bằng suy đoán**. Không dùng doanh thu trong báo cáo để thay số đếm trong két.
- Phạm vi báo cáo này là nghiệp vụ **bán hàng, cọc đặt bàn và hoàn bán**. Phiếu mua hàng/chi lương không mở hóa đơn bán giả. Trang chỉ đọc có giới hạn 2.500 bản ghi mỗi nhóm/ngày; vượt giới hạn báo rõ, không cho số liệu một phần.

## Bằng chứng chạy thử

- 13/13 test mục tiêu trên MySQL `recon_qa_test`: 5 nghiệp vụ thuần, 5 API liên phân hệ, 3 hóa đơn hồi quy. Ca 500k dùng API xác nhận cọc, API thu POS và API phiên két thật: gọi thu lần hai bị 409; chỉ có 2 phiếu tiền thật trong fixture, không có phiếu khi áp cọc.
- 50/50 trong toàn thư mục test/cashbook trên schema QA riêng (gồm tranh chấp đóng ca/ghi phiếu và hồi quy hạch toán). TypeScript backend + frontend đạt; 409/409 test frontend đạt.
- **10/10 Playwright mục tiêu**: tại 1280, 393 và 320 px, 6 ca UI cô lập API và 3 ca trên Chrome nối API/MySQL thật; thêm 1 ca chốt phiên với tiền đếm 400.000₫, chênh 0₫ và đọc lại đúng người xác nhận. Kiểm được Hóa đơn ↔ phiếu thu tiền mặt; từ phiếu cọc ngân hàng mở đúng đặt bàn; đã sửa nút Đóng chi tiết đặt bàn cho bàn phím/trợ năng. Không khẳng định toàn bộ Playwright cũ hay GitHub CI đã đạt.
- Đã tắt API loopback riêng sau smoke. Lượt full khởi chạy lúc đang sửa code có cache router cũ và 2 ca lệch (kiểm ngày/ID không hợp lệ); đã dừng có kiểm đúng tiến trình, không lấy làm kết quả cuối. 13/13 ca trên bản cuối đã chạy lại lúc 11:34:30 ICT. Lượt toàn backend khởi động sạch trên cùng bản đóng băng từ 11:37 ICT.
- **Kết quả full backend cuối: 1.248/1.249 ca đạt; 155/156 file đạt; 578,67 giây**. Một ca rollback khi audit thất bại thuộc `test/employee-schedules/employee-schedule-resignation.api.spec.ts` dừng ở **beforeEach dòng 60**: Prisma P2034 khi tạo hai ca làm việc bằng `Promise.all`, trước khi chạy assertion. Chạy lại đúng file, không sửa source, trên schema QA riêng: **4/4 đạt**. Không gọi full backend xanh. Việc theo dõi riêng: tránh tranh chấp khi dựng fixture hai ca làm, rồi chạy lại toàn bộ CI. Không có lỗi dòng tiền mới được quan sát trong lượt frozen.
- Kết thúc: đã dừng riêng API fixture 51796 và MySQL fixture 51682 sau khi đối chiếu PID/cổng/thư mục dữ liệu; không đổi dịch vụ 3307, không xóa tệp test.
- Nhật ký QA trên máy Windows: trong `%TEMP%\crispy-drawer-qa-c54265e4cf7e433c8ce3e21ec1941089\`, `backend-final-frozen.log` là lượt đóng băng, `recon-schedule-retry.log` là lần chạy lại file lịch; `recon-backend-all.log` là lượt cũ không dùng để chốt. Chỉ chia sẻ nhật ký test sau khi xem lại; không chia sẻ toàn bộ thư mục QA (có cấu hình kết nối tạm).

## Tiếp tục ngày 28/12/2026 — Ca thu ngân và chọn ngày đối soát

- [x] Mở mục Ca thu ngân từ điều hướng Thu ngân, có lối tắt đến Bán hàng và Đặt bàn. Dùng lại phiên két và quyền mở, chốt đã có.
- [x] Hiển thị ngày Việt Nam theo `DD/MM/YYYY`, dùng `YYYY-MM-DD` trong truy vấn đối soát; dùng lại lịch của Báo cáo.
- [x] Kiểm tra Chrome desktop/mobile cho điều hướng, mở/chốt và xem lại số đếm, số tiền mặt đang theo dõi và chuyển tháng trên lịch. Playwright đạt 16/16 ca Sổ quỹ và lịch Báo cáo, 2/2 ca Thu ngân–Bếp. Kiểm tra lịch với múi giờ trình duyệt UTC ở thời điểm Việt Nam đã sang ngày mới.
- [x] Kiểm tra phiên két qua API/MySQL từ giao diện với tồn đầu 100.000 ₫, thực đếm 95.000 ₫. Lý do là bắt buộc khi lệch, và −5.000 ₫ cùng lý do vẫn đọc được khi mở lại phiên đã chốt.
- [x] Suite backend đạt 1.337/1.337 ca trong 170 tệp trên MySQL 8.4, sau 41 migration. Frontend đạt 442/442 ca trong 113 tệp. Typecheck hai workspace và build backend/web đạt. Lint không có lỗi, còn 12 cảnh báo frontend và 2 cảnh báo backend ở các file ngoài phạm vi sửa.
- Dùng hai schema `_test` riêng cho Vitest và Playwright. Lần chạy đầu gặp mật khẩu mẫu không khớp, đã đồng bộ tài khoản fixture trong schema Playwright trước khi chạy lại. Ảnh và trace lưu local trong `.local-tools/cashier-resume-qa/`. Chưa chạy CI GitHub hoặc kiểm tra ứng dụng native.

## Tối giản thanh điều hướng Thu ngân

- [x] Giữ một mục “Ca thu ngân” trên điều hướng, bỏ nhãn vai trò “Thu ngân” lặp ở đầu trang và giữ nhãn “Bếp”.
- [x] Kiểm tra điều hướng ở 393, 1024 và 1280 px. Playwright đạt 16/16 ca Sổ quỹ và điều hướng trên Chrome, gồm đối soát theo ngày và mở/chốt két qua API/MySQL test riêng trên desktop và mobile.
- [x] Frontend đạt 462/462 test. Typecheck, lint file thay đổi và build web đạt.

## Tích hợp ca tiền mặt vào Sổ quỹ

### Phase 1: Gộp điều hướng và giữ liên kết chứng từ
**Status:** complete

- [x] Giữ một mục Sổ quỹ trong menu chính. Bên trong có Thu / Chi, Ca tiền mặt và Đối soát theo ngày.
- [x] Thu / Chi mở khi vào từ menu, có nút lập phiếu và xuất sổ. Liên kết phiếu mở đúng chứng từ, liên kết ca mở đúng ca.
- [x] Ca tiền mặt cho xem số dự kiến và thao tác chính ngay trong danh sách. Dùng lại API, phân quyền và logic chốt khi dữ liệu thay đổi.

### Phase 2: Lối tắt từ Bán hàng
**Status:** complete

- [x] Hiện một dòng trạng thái lấy từ ca của quỹ tiền mặt mặc định hoặc quỹ duy nhất. Bấm mở đúng chi tiết nếu có ca, hoặc vào mục Ca tiền mặt nếu chưa mở.
- [x] Khi có nhiều quỹ và thiếu quỹ mặc định, đưa người dùng vào mục chọn quỹ. Với ca của nhân viên khác, hiện Xem ca theo quyền thực tế. Khi thiếu cấu hình hoặc dữ liệu lỗi, không hiển thị trạng thái ca suy đoán.
- [x] Cập nhật khi máy khác mở/chốt hoặc khi kết nối lại. Luồng thanh toán tiếp tục sử dụng quy tắc hiện có.

### Phase 3: Kiểm chứng và bàn giao
**Status:** complete

- [x] Kiểm tra Thu / Chi, Đối soát theo ngày, liên kết hóa đơn ↔ phiếu ↔ ca và điều hướng trên desktop/mobile.
- [x] Kiểm tra mở ca, vào đúng ca từ Bán hàng, chốt và đọc lại khi dùng API với MySQL test riêng. Kiểm tra trạng thái ca của người khác và trường hợp nhiều quỹ.
- [x] Chạy typecheck, lint, test frontend, build web và kiểm tra diff. Ghi kết quả thực tế cùng mã và test hồi quy.

## Next Step

Theo dõi GitHub CI của commit tích hợp ca tiền mặt.

### Nhật ký kiểm chứng

- Typecheck, lint các file nguồn thay đổi và build Expo web đạt. Vitest frontend đạt 462/462. Lượt Vitest đầu còn kỳ vọng tab Ca thu ngân cũ, đã cập nhật ca kiểm tra điều hướng theo cấu trúc mới.
- Playwright đạt 38/38 ca trên Chrome desktop và mobile với MySQL `crispy_cashbook_unified_test`, gồm luồng Sổ quỹ, bố cục chứng từ, điều hướng và Thu ngân–Bếp. Hai cửa sổ Bán hàng kiểm tra mở/chốt qua API thật và cập nhật trạng thái qua Socket.IO. Các ca nhiều quỹ và xem ca của người khác dùng API giả lập. Dịch vụ test đã dừng sau kiểm chứng.
