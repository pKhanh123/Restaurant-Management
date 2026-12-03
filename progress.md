# Tiến độ — 2026-11-14

- Bắt đầu khảo sát hai vấn đề còn mở từ biên bản tham chiếu chéo. Đã đọc `planning-with-files` và `brainstorming`.
- Đã xác nhận phương án sửa demo: khi mật khẩu mẫu không còn đúng, dẫn về form đăng nhập bằng tên tài khoản vừa chọn và thông báo dùng mật khẩu được cấp. Luồng QR E2E sẽ chuẩn bị đặt bàn/check-in qua API, thao tác gọi món ở browser và kiểm xác nhận/KDS.
- Demo fallback đã triển khai: lỗi INVALID_CREDENTIALS từ nút demo chuyển sang form với username đúng và thông báo mật khẩu được cấp; test 2/2 qua.
- QR E2E mới đã qua 2/2 ca desktop/mobile: đặt bàn → cọc → check-in → QR order → chờ thanh toán → thu ngân duyệt → KDS thấy món. Database test đã reset theo 36 migration chuẩn sau lỗi seed cashbook cũ.
- Web export qua sau khi tách native/web entry. Android export qua với Hermes bundle 7.52 MB khi TEMP/TMP nằm trong workspace.
- Tổng E2E 36/36 ca qua trên database test sạch; frontend 92/92 file, 338/338 ca qua; frontend typecheck qua; backend QR/đặt bàn 3/3 file, 22/22 ca qua.

## Chốt kết quả — 2026-12-03

- Đối chiếu log lượt chạy đầy đủ hoàn tất 2026-11-14: 136/136 file, 1.136/1.136 ca backend qua (1.512,09 giây); kết quả ứng với commit 0114ddb. Không tuyên bố đây là lượt chạy mới ngày 2026-12-03.
- Lượt đầu timeout ca snapshot 50.001 dòng khi emulator khởi động đồng thời; chạy lại riêng và toàn bộ suite khi emulator/API dừng đều qua, không đổi timeout.
- Android emulator Pixel_3a/Expo Go SDK 54 đã chạy app với backend thật trên crispy_bite_test: demo fallback khi mật khẩu tùy chỉnh, nhập mật khẩu được cấp, tải 27 món và duyệt Bán hàng/Bàn/Đặt bàn/Đơn hàng/Sổ quỹ. Không có crash trong các bước đã kiểm; đây là smoke test, không phải E2E giao dịch native toàn hệ thống.
- Thiết bị Android vật lý chưa được kết nối ADB nên chưa thể nghiệm thu phần máy thật. Lưu ảnh và tổng kết log vào docs/test-evidence để chuyển máy.
- Khi push phát hiện remote có commit backend `ab1e478` ngày 03/12; đã rebase tài liệu lên commit đó và chạy lại toàn bộ backend trên `3aeb2ee`: **136 file, 1.138 ca qua** trong 1.966,88 giây. Không có thay đổi mã ứng dụng trong phần bàn giao nghiệm thu này.
