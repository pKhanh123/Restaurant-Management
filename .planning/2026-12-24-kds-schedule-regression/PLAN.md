# Crispy Bite: hồi quy KDS và lịch nghỉ việc

- Mốc: a89fa3f; CI #28: 104 đạt, 6 lỗi KDS cùng kịch bản, 12 skip.
- [x] Test KDS: tạo đơn mang đi chưa thu, dùng phiên Bếp riêng và đợi GET thành công; xác nhận API và giao diện đều chưa có phiếu; Thu ngân thu tiền qua UI, rồi kiểm đúng phiếu tên món và thao tác trên Bếp ở 390, 1024, 1440 px. Không đổi quy tắc thu trước.
- [x] Test lịch nghỉ việc: dựng ba WorkShift tuần tự trong beforeEach để tránh tranh chấp DB; giữ nguyên assertion và sản phẩm, không thêm retry.
- [ ] Dựng frontend/backend tách biệt, áp migration/seed vào MySQL tạm, chạy test Lịch nhân viên hai lần và Playwright KDS ở cả hai project.
- [ ] Chạy toàn bộ Playwright local giống CI trên MySQL tạm, báo tổng đạt/thất bại/bỏ qua. Chưa push hay merge; GitHub CI chưa có kết quả mới.

## Kết quả kiểm thử mục tiêu
- Playwright KDS: 6/6 đạt (390, 1024, 1440 px trong cả hai project), xác nhận đơn trước/sau khi thanh toán.
- Lịch nghỉ việc: 4/4 đạt hai lần liên tiếp, không dùng retry.
- TypeScript cả hai workspace đạt, frontend 409/409, lint không lỗi (còn cảnh báo).
- Hồi quy đầy đủ backend và Playwright local đã bắt đầu; chưa có kết quả cuối, không phải CI mới trên GitHub. Chỉ hai file test có thay đổi.

## Hiệu chỉnh cách chạy hồi quy
- Lượt Playwright đầu: 108 đạt, 12 skip, hai ca QR bị chặn ngay bởi kiểm tra cấu hình test DB (tên schema/URL không khớp CI); không thay bộ chặn.
- Lượt backend đầu: schema dựng từ bản sao cấu trúc thiếu dữ liệu nền được tạo qua migration; lỗi khóa ngoại không dùng để kết luận lỗi sản phẩm.
- Đã dựng lại hai schema sạch riêng và áp migration từ đầu. Playwright nhận hai URL trỏ cùng schema mẫu crispy_bite_test; Vitest backend có URL phát triển tách khỏi URL test. Không đổi hai bản sửa, không đụng DB vận hành, không push.

## Chốt kiểm tra lại tuần tự (24/12, khoảng 14:56 ICT)
- Lượt hồi quy local trên schema đã migrate: Playwright 109 đạt / 1 timeout / 12 skip theo cấu hình; backend 1.248 đạt / 1 timeout.
- Chạy riêng trên schema mới với tất cả migration, một lượt mỗi ca, không chạy đồng thời: Playwright Thu ngân → Bếp 1/1 (ca 5,4 giây), Vitest QR thiếu nguyên liệu 1/1 (ca 6,7 giây). Các ca ngoài bộ lọc QR không được tính là kiểm thử lại.
- Không tăng giới hạn, không retry, không sửa thêm code. Không tái hiện hai timeout ở lượt tuần tự; chưa xác định nguyên nhân tải chính xác. Không gọi cả hai bộ hồi quy xanh dựa trên hai lần chạy riêng.
- Nhật ký QA: sequential-cashier.log và sequential-qr.log ở cùng thư mục QA Playwright. Chưa push hoặc merge; bước tiếp theo là CI của commit mới khi có phê duyệt.
