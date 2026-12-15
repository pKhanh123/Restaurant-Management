# Quy tắc vòng đời đơn và phân quyền

Phạm vi: chỉnh hành vi trên nhánh local, không đổi enum, không sửa dữ liệu lịch sử. Các API vẫn trả hai trường độc lập: trạng thái phục vụ và trạng thái thanh toán.

## Hai trục, hai mốc

| Trục | Quy tắc |
| --- | --- |
| Phục vụ | PENDING (chờ bếp) → PREPARING (đang chế biến) → READY (sẵn sàng) → COMPLETED (đã phục vụ). CANCELLED là trạng thái kết thúc riêng. |
| Thanh toán | UNPAID (chưa thanh toán), WAITING_CONFIRMATION (đang đối soát), PAID (đã thanh toán), VOIDED (đã vô hiệu). Chỉ ghi paidAt khi thu/xác nhận thành công; không suy ra đã phục vụ. |
| Đóng bàn | Đơn đang phục vụ dù đã thu, hoặc đã phục vụ nhưng còn phải thu, vẫn giữ bàn. Khi không còn đơn hoạt động, tôn trọng khách đặt bàn đã check-in và trạng thái cần dọn. |
| Hủy/trả | Đơn đã phục vụ không quay ngược về chờ. Đơn đã hủy/vô hiệu không được thu tiền. Trả hàng đã thanh toán đi luồng trả hàng, không dùng hủy đơn để hoàn tiền. |

## Vai trò và điều kiện

| Vai trò | Hành động |
| --- | --- |
| Khách | Đặt tại bàn qua luồng QR hiện hành; khai báo chuyển khoản theo luồng đã có; không tự xác nhận thu tiền hoặc tiến độ bếp. Không mở rộng dữ liệu trả về từ QR. |
| Thu ngân | Tạo đơn thường, thu/đối soát thanh toán theo đúng luồng; không thay trạng thái chế biến qua quyền thu ngân. |
| Bếp | Đọc đơn đủ điều kiện, chỉ tiến tới bước phục vụ kế tiếp. Danh sách KDS và thao tác đều phải cùng xét điều kiện QR. |
| Admin | Có quyền vận hành/quản trị theo nghiệp vụ, nhưng không bỏ qua trạng thái kết thúc, điều kiện thanh toán hoặc điều kiện vào bếp. |

QR yêu cầu trả trước chỉ vào bếp sau khi xác nhận trả tiền hoặc cấp trả sau hợp lệ. Việc thu tiền không tự động báo món đã phục vụ; trạng thái tiền và trạng thái bếp cập nhật bằng các sự kiện đúng loại.

## Báo cáo

- Bán hàng cuối ngày: hóa đơn đã thanh toán, theo paidAt ngày kinh doanh Việt Nam, không tự suy diễn timestamp cũ còn thiếu. Giá trị hóa đơn không phải tiền thực nhận.
- Hàng hóa: số món đã phục vụ theo completedAt, có thể gồm món phục vụ trước khi thu.
- Thu chi: tiền thực ghi theo chứng từ/giao dịch. Không đổi quy tắc trả hàng trong đợt này.
- Không chuyển dữ liệu cũ sang trạng thái mới bằng suy đoán. Chưa hợp nhất với nhánh hủy một phần món hoặc nhánh khóa tài khoản.

## Cổng nghiệm thu

Đối chiếu hai thứ tự thu trước/phục vụ trước, QR trả trước/trả sau, trạng thái kết thúc, thu trùng, bàn còn hoạt động, và ba loại báo cáo. Chỉ báo xanh cho các bài đã chạy thành công trên schema thử nghiệm riêng.

- Playwright: 2/2 (Chromium desktop và viewport di động) trên MySQL thử nghiệm; đối chiếu luồng Thu ngân → KDS → bàn → báo cáo.
- Frontend: 343/343 ca Vitest. Backend: lượt hồi quy cuối 18/18 ca về trạng thái, QR và hủy; 142 ca báo cáo MySQL đã qua (gồm một ca chạy lại sau khi sửa fixture Windows).
- Cổng trước tích hợp: chạy lại luồng hủy một phần món và khóa tài khoản trên một nhánh thử nghiệm chung nếu có phê duyệt. Chưa chạy kiểm thử kết hợp ba nhánh.
