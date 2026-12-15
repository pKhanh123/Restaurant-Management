# Đồng bộ Thu ngân – Bếp – Bàn (15/12/2026)

## Lỗi đã xác nhận

- Hai cửa sổ đang thử cùng cổng 4016. Một đơn đã thu tiền nhưng chưa phục vụ vẫn xuất hiện trong danh sách đơn hoạt động của bàn. Thẻ bàn lấy toàn bộ danh sách đó làm số đơn chưa thu, nên Bàn 51 hiển thị sai.
- API nội bộ của Bàn không ánh xạ tên món, trong khi Bếp có tên từ cùng danh mục. Các sự kiện bàn chỉ cập nhật badge/current order ID, chưa luôn tải lại món cho những cửa sổ khác.
- Tên món, số lượng, tùy chọn và ghi chú được giữ tách khỏi trạng thái thanh toán và tiến độ. Các cập nhật mạng tải lại dữ liệu mới ở nền; một phản hồi cũ không được ghi đè kết quả mới. Không thay đổi dữ liệu QR công khai.

## Nghiệm thu

- Backend table-order-consistency: 7/7. TypeScript frontend và backend, build web: đạt.
- Playwright 6/6 ca hồi quy (thu trước/phục vụ trước, hủy một phần, QR) trong lượt rộng. Hai ca đa cửa sổ mới đạt ở lượt chạy tập trung sau khi sửa kỳ vọng dấu nhân `×`; mô phỏng Desktop Chrome và viewport mobile.
- Ca mới xác nhận: cửa sổ Thu ngân đang mở bàn nhận đơn từ máy chủ, hai màn cùng tên món và ghi chú, hủy 2/5 đồng bộ còn 3, thu tiền vẫn giữ vé ở bếp, thẻ bàn hiển thị đúng đã thu và chưa phục vụ, tiến độ chế biến tới Thu ngân mà không reload.
- Preview biệt lập: http://127.0.0.1:4018/local-preview . Ba bàn mẫu 51/52/53 có tên, số phần, mã đơn và trạng thái trùng nhau qua API hai vai trò. Bàn 51 đã thu, đang chờ bếp. Bàn 54 trống để thử. Nếu thử hai màn, dùng cùng cổng 4018 và hai phiên Chrome riêng.
- Quy tắc giữ/giải phóng bàn không đổi. Hệ thống chưa biết lúc khách rời ghế. Muốn giữ bàn dù đã phục vụ và đã thu, cần xác nhận riêng nghiệp vụ “Khách rời bàn / Trả bàn”; không tự suy ra trên thời gian chờ.
- Giữ nguyên BR cũ/preview 4016. Không dữ liệu thật, không migration mới, không push/merge/deploy.
