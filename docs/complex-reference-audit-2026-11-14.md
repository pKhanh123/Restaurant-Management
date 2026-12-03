# Kiểm tra chức năng tham chiếu chéo — 2026-11-14

## Kết quả

- E2E với backend thật và MySQL `crispy_bite_test`: 32/32 ca qua trên Desktop Chrome và Mobile Layout. Luồng thu ngân → hóa đơn → bếp nay khẳng định tên món thật trên cả hóa đơn và ticket.
- Backend MySQL: 79/79 ca qua ở 8 file đặt bàn, hoàn trả nhập hàng, công nợ nhà cung cấp, snapshot báo cáo cuối ngày, món hủy, cashbook đồng thời và hoa hồng. Nhóm đơn hàng đã qua 124/124 ca trong lượt kiểm trước.
- Frontend: 92/92 file, 337/337 ca qua với lệnh `npm run test:frontend`; `npm run typecheck --workspace frontend` qua. Đã sửa setup test cho module Expo native dùng trong helper PDF, cập nhật mock in báo cáo và dữ liệu giả lập phân trang nhân viên.

## Đã xử lý trong lượt tiếp theo

- Nút tài khoản dùng thử vẫn đăng nhập một chạm khi mật khẩu mẫu còn đúng. Nếu máy chủ trả `INVALID_CREDENTIALS`, màn hình điền sẵn tên tài khoản và yêu cầu mật khẩu được cấp; không đưa mật khẩu tùy chỉnh vào frontend. Unit test và E2E desktop/mobile xác nhận fallback.
- E2E QR mới đi từ tạo đặt bàn, khai báo và xác nhận cọc, check-in, gọi món trong trình duyệt khách đến xác nhận chuyển khoản và ticket bếp. Test kiểm đơn không xuất hiện trong KDS trước khi thu ngân xác nhận. Với Sổ quỹ đã kích hoạt, fixture dùng API quản trị tạo tài khoản BANK khi seed chưa có, rồi dùng tài khoản này cho cả hai giao dịch.
- Web build từng thất bại vì entry Android nạp `InitializeCore` cho web. Đã tách entry theo nền tảng; web export và Android Hermes export đều qua.

## Nghiệm thu bổ sung

- E2E với backend thật và MySQL test dựng từ 36 migration: **36/36 ca qua** trên Desktop Chrome và Mobile Layout.
- Frontend: **92/92 file, 338/338 ca qua**, frontend typecheck qua.
- Backend nhóm đặt bàn và đơn QR: **3/3 file, 22/22 ca qua**. Các nhóm khác 79/79 ca và nhóm đơn hàng 124/124 ca đã qua ở lượt kiểm trước.
- Android Hermes bundle xuất thành công. UI native đã được kiểm thêm trên emulator Pixel_3a, Expo Go SDK 54 với backend thật: đăng nhập bằng mật khẩu seed tùy chỉnh, tải 27 món và chuyển các tab Bán hàng, Bàn (24 bàn), Đặt bàn, Đơn hàng, Sổ quỹ. Ảnh được lưu trong [bằng chứng Android](test-evidence/android-2026-11-14/README.md).

## Chốt hồi quy đầy đủ — đối chiếu ngày 2026-12-03

- Log lượt chạy hoàn tất ngày 2026-11-14 xác nhận **136/136 file, 1.136/1.136 ca backend qua**, thời gian 1.512,09 giây. Đã đối chiếu lại log ngày 2026-12-03; kết quả này ứng với commit `0114ddb`, không phải lượt test mới ngày 2026-12-03.
- Lượt đầu 1.135/1.136 ca qua; ca 50.001 dòng snapshot timeout khi khởi động emulator đồng thời. Ca này qua riêng trong 19,95 giây và qua trong lượt đầy đủ cuối trong 17,47 giây sau khi dừng emulator/API. Không tăng timeout hoặc đổi mã nghiệp vụ để làm test qua.
- Kết quả tổng kết và SHA-256 của log gốc được lưu trong [bằng chứng backend](test-evidence/backend-full-2026-11-14.txt).

## Kiểm lại sau tích hợp remote — 2026-12-03

- Nhánh remote bổ sung commit `ab1e478`: trừ nguyên liệu theo BOM khi đơn QR được xác nhận trả trước và chặn hoàn dư tồn khi hủy đơn chưa giữ tồn. Đã giữ nguyên thay đổi này khi tích hợp tài liệu nghiệm thu.
- Chạy lại toàn bộ backend trên commit `3aeb2ee` (bao gồm `ab1e478`): **136/136 file, 1.138/1.138 ca qua**, thời gian **1.966,88 giây**. Hai ca mới nằm trong nhóm phân quyền đơn đặt bàn/QR, nhóm này qua 9/9.
- Không đổi timeout, không sửa mã để bỏ qua lỗi. Database được guard trước chạy và chỉ dùng `crispy_bite_test`.
- [Tổng kết và hash log ngày 03/12](test-evidence/backend-full-2026-12-03.txt). Đây là kết quả backend mới nhất; ảnh Android vẫn thuộc lượt smoke test ngày 14/11, không phải lượt UI mới ngày 03/12.

## Giới hạn kiểm thử

Toàn bộ backend đã được chạy lại như kết quả trên. Database dev không bị seed/reset; chỉ `crispy_bite_test` được dựng lại để kiểm thử. Android emulator mới kiểm các màn hình và đăng nhập nêu trên, chưa phải E2E toàn bộ giao dịch native. Chưa có điện thoại vật lý kết nối ADB, nên kiểm chứng trên thiết bị vật lý vẫn chưa hoàn thành.
