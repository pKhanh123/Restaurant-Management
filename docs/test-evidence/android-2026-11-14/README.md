# Android native smoke test — 2026-11-14

Đối chiếu và lưu bằng chứng ngày 2026-12-03. Mã nguồn được kiểm: commit `0114ddb` trên `codex/taste-redesign`.

## Môi trường

- Android emulator AVD `Pixel_3a`, x86_64, 1080 × 2220, Expo Go SDK 54.
- Emulator chạy headless vì cửa sổ Qt gặp lỗi OpenGL của host.
- Metro: `exp://10.0.2.2:8081`; API: `http://10.0.2.2:4000`.
- Backend thật và MySQL `crispy_bite_test`; guard xác nhận database dev/test khác nhau trước reset/seed. API dùng `NODE_ENV=development` để mở cổng, `DATABASE_URL` ép sang URL test.

## Các bước đã kiểm

1. Mở bundle native mới nhất; màn hình đăng nhập hiển thị.
2. Nút demo thu ngân nhận `INVALID_CREDENTIALS` với mật khẩu seed tùy chỉnh, điền sẵn `cashier` và yêu cầu mật khẩu được cấp.
3. Nhập mật khẩu từ cấu hình test, đăng nhập thành công; tải được 27 món. Mật khẩu không lưu trong bằng chứng.
4. Chuyển qua bốn tab Bàn, Đặt bàn, Đơn hàng, Sổ quỹ; xác nhận trạng thái selected qua accessibility tree và quan sát ảnh.

## Ảnh sau khi đăng nhập

- [Bán hàng: 27 món](android-cashier-clean.png)
- [Bàn: 24 bàn sẵn sàng](android-tables-clean.png)
- [Đặt bàn: trạng thái danh sách rỗng](android-reservations-clean.png)
- [Đơn hàng: bộ lọc hóa đơn](android-orders-clean.png)
- [Sổ quỹ: chưa kích hoạt trong seed test](android-cashbook-clean.png)

Không thấy crash trong các bước trên. Phím nổi reload/menu bên phải thuộc Expo Go. Các lỗi mạng lúc API chưa mở đã biến mất sau khi bật API và tải lại app.

## Giới hạn

Đây là smoke test UI thu ngân trên emulator, chưa bao phủ E2E giao dịch toàn bộ native, thiết bị ngoại vi, in/chia sẻ file hoặc điện thoại vật lý. Không có điện thoại vật lý kết nối ADB trong lượt thực hiện. Không suy rộng kết quả E2E desktop/mobile layout sang toàn bộ hành vi native.
