# Rà lỗi logic Crispy Bite · 15/12/2026

## Phạm vi
- Mốc trước sửa: `50fe62c`. Tách nhánh `codex/logic-audit-20261215`. Không push hay sửa bản 4018. Không thao tác dữ liệu thật.
- Kiểm thử diện rộng trên baseline; rà mã theo dòng nghiệp vụ. Các thay đổi có ảnh hưởng chính sách nhưng chưa thống nhất không đổi ngầm.

### Phase 1: Kiểm kê và thiết lập đường chuẩn
**Status:** complete
- [x] Xác nhận các nhóm API: đặt bàn/QR, đơn/bếp, bàn, hoàn trả, tiền/thu-chi, kho/nhập, danh mục/giá/voucher, nhiệm vụ nhân viên/chấm công và báo cáo.
- [x] Tách schema mới cho baseline và test bản sửa; không dùng schema preview đang thử.
- [x] Chốt kết quả suite rộng backend/frontend và ghi rõ lỗi nền nếu còn.

### Phase 2: Sửa lỗi kiểm chứng được
**Status:** complete
- [x] Bảng nhập kho cùng nguyên liệu: lấy số lượng và giá vốn hiện hành trong lần đọc có khóa, cập nhật sổ và audit trong giao dịch, không dùng snapshot cũ.
- [x] Báo cáo Thu/Chi: giữ phiếu gốc **thủ công** nếu có phiếu đảo đã ghi sổ; tách ngày phát sinh và ngày đảo. Không tính phiếu hủy đứng riêng.
- [x] Liên kết tài khoản nhân viên: chưa lưu thay đổi thì không hiện nút khóa trên tài khoản cũ, không để xác nhận cũ tiếp tục.
- [x] Đơn tại bàn: chặn bàn chờ dọn ở server (đọc bàn đang giữ khóa), gửi lại đúng đơn cũ không tạo thêm đơn. Bàn có khoản đang chờ xác nhận không được đổi sang trống/chờ dọn.

### Phase 3: Chốt kết quả
**Status:** complete
- [x] Chạy test tồn kho đồng thời, thu chi qua ngày, quyền/link nhân viên, dọn bàn, QR và kiểm tra kiểu.
- [x] Giữ preview hoặc chỉ dẫn kiểm chứng trên bản local riêng khi đã xanh. Chốt commit và ghi các chính sách đang chờ người dùng quyết định.

## Các quyết định nghiệp vụ chưa thay đổi
- Tách khách còn ăn khỏi việc đã phục vụ/đã thanh toán: quy tắc hiện tại vẫn giữ nguyên; cần xác nhận nút Trả bàn và chính sách với đặt chỗ đã check-in.
- Ngày nghỉ việc ở tương lai: màn hồ sơ/lịch có thể giữ lịch đến ngày cuối, kiosk hiện chặn khi đã chuyển trạng thái Nghỉ việc. Cần thống nhất nghỉ có hiệu lực ngay hay cuối ngày ghi trên hồ sơ; không tự mở thêm quyền.
- Hoàn tiền trên đơn có giảm giá/VAT: có thể cần phân bổ lại giảm giá theo món khi hoàn một phần. Chưa đổi công thức tài chính hoặc viết lại lịch sử.

## Next Step

Duyệt bản local và thống nhất các chính sách còn mở nếu cần mở rộng. Không gắn nhãn đã chạy lại toàn bộ backend trên commit mới.

## Kết quả trên bản sửa

- Tạo đơn: đã tái hiện va chạm mã trên Playwright QR. Chỉ khi MySQL xác nhận trùng **mã đơn** mới thử mã khác sau rollback. Khóa chống tạo trùng vẫn trả đúng đơn cũ; các lỗi khác không được thử lại mù. Giữ định dạng mã cũ để phiếu/quầy vẫn nhận diện được. Ca ép trùng mã đã đạt.
- Frontend **357/357** (98 tệp), backend **81/81** lượt tập trung kho/bàn/QR/báo cáo, **21/21** lượt mã đơn/tái gửi/bàn (có trùng các ca chạy trước), **7/7** người nhận QR sau khi chỉnh fixture theo bước trả sau thực tế.
- Playwright **12/12** sau sửa (desktop và viewport mobile): Thu ngân/Bếp, hủy một phần, trạng thái thu/phục vụ, QR, vai trò và đồng bộ. Typecheck backend/frontend và build web đạt. Không xác nhận thiết bị native.
- Preview local **http://127.0.0.1:4020/local-preview** dùng schema giả riêng, HTTP 200 với build sau sửa. Không đổi 4018 hoặc database người dùng.
- Lượt diện rộng backend trên mốc trước sửa: **1.190/1.191 ca, 149 bộ**. Ca duy nhất trượt dùng fixture QR cũ cho bếp nhận đơn trước khi được phép. Đã chỉnh fixture qua bước xác nhận trả sau, giữ assertion từ chối trước khi đủ điều kiện và chạy lại **7/7** ca người nhận đơn trên bản sửa. Chưa chạy lại toàn bộ 149 bộ trên commit mới.
