# POS dùng cọc đặt bàn — biên bản kiểm thử 24/12/2026
**Trạng thái:** Đã áp mã đã nghiệm thu vào thư mục chính Windows, trên nền `a89fa3f99e81906e9690875ef54d928eeac88c21`. Chưa commit, không push/merge, không triển khai. Không seed/migrate thư mục dữ liệu vận hành.

Bản vá đối chiếu SHA-256: `60469D9AE82166A0264CBB04CF341B002C8841EB7100756589465682DE12870F`. Git apply dry-run trước và reverse dry-run sau khi áp đều đạt; diff check sạch. Kiểm lại hash `TASKS.md` và cấu trúc BOM trước/sau: giữ nguyên. Hướng dẫn thao tác: [POS dùng cọc đặt bàn](../../design-plans/2026-12-24-pos-booking-checkout-guide.md) (file local).

## Kết quả đã xác minh
| Mức | Bằng chứng |
|---|---|
| Red, trước sửa | 2/2 ca mới thất bại đúng lý do: chọn lượt của bàn khác vẫn 201; chưa có endpoint báo giá thu ngân. |
| API, MySQL cách ly | **37/37** (2 ca POS mới, 13 nghiệp vụ QR/ngoại lệ, 16 Đặt bàn, 6 liên kết quỹ). Không dùng database vận hành. |
| Chromium thật | **6/6**, cả desktop và 393 px: thu qua Bàn/hóa đơn, cọc đủ, cọc thiếu và báo giá bị cũ. |
| Chromium giao diện mô phỏng | **2/2**, desktop và 393 px: POS mặc định không gắn, chọn đúng lượt, thấy báo giá, chặn nút khi 409, tải lại, đối chiếu cùng một số tại Bàn/hóa đơn. |
| In | Unit PDF **2/2**; thêm 1 ca hóa đơn thật xuất HTML và mở Chromium chế độ in. Đơn 140.400đ dùng đủ cọc hiển thị “Áp cọc, không thu thêm”, thu thêm 0đ. |
| Thư mục chính sau áp | Typecheck backend và frontend đều đạt. Vitest mục tiêu phiếu in + màn Đặt bàn **4/4**. |

## Kiểm tra nghiệp vụ trọng yếu
- Chỉ áp dụng khi Thu ngân/Admin chọn lượt đang check-in đúng bàn và khách; đơn cùng bàn không tự gắn. Khóa và đối chiếu, kiểm số dư cọc còn sử dụng được trong cùng giao dịch thu. Khác số hoặc sai lượt thì từ chối và không ghi kho/quỹ. Khi hai lượt cùng dùng cọc, chỉ giao dịch còn khớp báo giá được ghi.
- Chốt 0đ: đơn giữ trạng thái chế biến, thanh toán chuyển PAID, có nhật ký áp cọc, không phát sinh giao dịch/phiếu thu 0đ và không giả phương thức tiền mặt. Bếp thấy sau thanh toán, hoặc nếu Admin duyệt ngoại lệ trả sau.
- Cọc ngân hàng không vào tiền mặt trong két. Chỉ thu thêm bằng tiền mặt mới vào phiên tiền mặt. Hóa đơn và phiếu in tách tổng, cọc đã áp và khoản thu thêm, không suy ra thu từ nhãn PAID.
- Đơn POS không xuất hiện trong danh sách QR chờ xác nhận hoặc bảng đọc công khai; không gọi được nhánh QR giữ kho bằng token của chính lượt. Đơn QR thật tuân quy trình hiện hành.
- Chưa xác minh trên thiết bị native hay vận hành thật; không ghép hoặc sửa chứng từ cũ.
