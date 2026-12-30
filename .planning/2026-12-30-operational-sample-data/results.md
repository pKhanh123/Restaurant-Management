# Kết quả seed local và thanh toán trực tiếp POS

## Dữ liệu đã bổ sung

Đích: MySQL local `127.0.0.1:3306/crispy_bite_dev`, 45 migration. Đây là dữ liệu **mô phỏng**, nhận diện bằng mã/tên/ghi chú hoặc quan hệ `SYN-OPS`; không phải doanh số, tiền hay thông tin khách thật.

| Nhóm mẫu mới | Số lượng |
|---|---:|
| Khách hàng / nhóm khách | 100 / 100 |
| Món / BOM / nguyên liệu | 100 / 100 / 100 |
| Bảng giá nhóm khách | 100 |
| Nhà cung cấp / đối tác giao | 100 / 100 |
| Bàn / voucher | 100 / 100 |
| Nhân viên / tài khoản mẫu khóa | 100 / 100 |
| Đặt bàn có cọc xác nhận | 100 |
| Hóa đơn | 110 (100 đã thu/phục vụ, 10 đang hoạt động) |
| Phiếu nhập / trả NCC | 100 / 100 |
| Phiếu kiểm kho / hao hụt | 100 / 100 |
| Phiếu trả khách | 100 |
| Phiếu thu/chi | 700, gồm chứng từ tự động và thủ công |
| Ca két đã chốt không lệch | 100 |
| Lịch / phiên chấm công | 100 / 100 |
| Dòng lương đã thanh toán | 100 trong một bảng mẫu |
| Quy tắc / phân công hoa hồng | 100 / 100 |
| Bút toán hoa hồng | 200 (ghi nhận và điều chỉnh trả hàng) |
| Đối tượng thu/chi khác | 100 |

Cấu hình chung như khu bàn, phòng ban, ca làm và bảng hoa hồng dùng số lượng phù hợp, không tạo 100 singleton. Thêm quỹ ngân hàng mô phỏng và quỹ tiền mặt riêng, không đặt thành mặc định. Sổ quỹ trước đó chưa kích hoạt nên đã khởi tạo một lần; số dư đầu kỳ tài khoản cũ giữ nguyên. Tài khoản mới có mật khẩu ngẫu nhiên và khóa; không đổi mật khẩu/quyền tài khoản đang dùng.

## Bảo toàn và kiểm logic

- Backup SQL có ACL riêng ngoài repo trước seed; restore và thử toàn bộ 100 mẫu trên database `_test` riêng cổng 3321 trước khi áp local.
- Đối chiếu từng bản ghi gốc trên 81 bảng bằng khóa chính và fingerprint: không thiếu/thay bản ghi nghiệp vụ cũ. Chỉ cho phép metadata kích hoạt Sổ quỹ và timestamp tài khoản của bước khởi tạo; không đổi số dư đầu kỳ cũ.
- Không chạy seed cũ có xóa toàn bộ ledger kho/nhật ký, không reset/truncate dev. Snapshot số tiền/trạng thái hóa đơn, kho, tài khoản và mật khẩu cũ được giữ.
- Tồn từng nguyên liệu mẫu khớp tổng giao dịch kho, không âm. 100 hóa đơn mẫu đã thu khớp giao dịch thu/cọc, hoàn không vượt số đã nhận. Lương trả/còn nợ cân; 100 ca chốt chênh lệch 0; số dư chạy của hai quỹ mẫu không âm.
- Chạy lại count 100 trả `replay: true`, không tăng số dòng/nhật ký hay thay dữ liệu. Test mở rộng 2→3 tạo bảng lương cho nhân viên mới, giữ bảng đã chốt.
- 5 đơn tại bàn chờ thu, 2 được duyệt trả sau chờ bếp và 3 đang chế biến giúp thử POS/Bếp. Không tự xác nhận nguồn kế hoạch mua hoặc coi bộ này là đánh giá dự báo thật.

## Giao diện và kiểm thử

- Sơ đồ POS mở form xác nhận tại chỗ, chọn phương thức/quỹ, áp cọc đúng quote và gửi tổng tiền đang hiển thị cho API; không chuyển sang Hóa đơn. Chống gửi trùng, chặn snapshot đã đổi, yêu cầu tải lại sau lỗi. Tiền mặt vẫn cần ca thu ngân đang mở theo quy tắc hệ thống.
- Backend: 177 tệp, 1.374/1.374 ca trên MySQL test riêng. Frontend: 118 tệp, 469/469 ca; kiểm lại 4 ca form POS sau sửa deps cũng đạt.
- Typecheck hai workspace, build backend/web và lint đạt; 0 lỗi, 14 cảnh báo cũ (2 backend + 12 frontend).
- Playwright desktop/mobile: 8/8 ca tạo đơn → mở lại từ bàn → xác nhận ngay POS → API PAID → KDS, cùng hồi quy quote cọc và gọi thêm. Không tạo/thu hóa đơn kiểm thử trên dev; giao dịch thử chỉ ở DB test.
- Kiểm UI chỉ đọc trên dữ liệu dev đã seed: 12/12 cho Khách hàng/Sổ quỹ/Nhân viên/Đơn hàng/Bàn/Kho trên desktop/mobile. Có ảnh danh sách mẫu; không bật trace chứa token đăng nhập.
- Runtime local `http://127.0.0.1:4000` phục vụ bundle mới; health, API và socket Thu ngân/Bếp đạt, thấy form xác nhận tại POS và 5 ticket KDS. Runtime chẩn đoán vẫn chưa bật quét tự hủy để giữ đơn mẫu cũ trong buổi kiểm tra. Native vật lý và tải lớn chưa thử.

Bằng chứng Git ignore: `.local-tools/consistency-test/samples-*.log`, `samples-verification.json`, `samples-dev-preservation.json`, `samples-ui/results.json` và ảnh cùng thư mục; ảnh E2E được lưu ở `samples-e2e-evidence/`. Dữ liệu SQL, token và bí mật không vào commit. CI phải kiểm trên commit được push trước khi coi là xác minh từ xa.
