# Bổ sung 100 mẫu theo nhóm nghiệp vụ

## Mục tiêu và nghiệm thu

- User xác nhận khoảng 100 cho mỗi nhóm chức năng, bổ sung vào DB local mẫu đang dùng.
- Nhóm nghiệp vụ chính: khách, món, nguyên liệu/BOM, nhà cung cấp, đối tác giao, bàn, voucher, đặt bàn/cọc, hóa đơn/thu tiền/trả hàng, nhập/trả NCC, kiểm kho/hao hụt, sổ quỹ, nhân viên/lịch/chấm công/lương/hoa hồng. Cấu hình singleton, enum và dữ liệu con giữ số lượng theo nghiệp vụ, không tạo 100 cấu hình vô nghĩa.
- Chỉ thêm dữ liệu có nhãn SYN-, dùng quan hệ và chứng từ hợp lệ; chạy lại không trùng hoặc sửa mẫu đã được người dùng thao tác; giữ nguyên dữ liệu, mật khẩu và quyền của tài khoản có sẵn.
- Backup trước khi seed dev; chạy trên DB test/bản sao trước. Không reset/truncate hoặc gọi script seed cũ có deleteMany giao dịch/nhật ký. Không gọi dữ liệu mẫu là doanh số thật.
- Kiểm kê trước/sau theo nhóm; kiểm thu/chi, tồn và khóa ngoại; typecheck/tests phù hợp; Playwright các danh sách chính desktop/mobile; cập nhật báo cáo và commit/push.

## Trạng thái

1. complete — kiểm kê schema, dịch vụ và seed hiện có; chốt cách bổ sung an toàn.
2. complete — generator có guard, nhãn, idempotency; integration giữ bản ghi cũ/replay/mở rộng count đạt, giao dịch đi qua dịch vụ nghiệp vụ.
3. complete — backup + rehearsal và seed dev 100 mẫu/nhóm đạt, gồm 700 phiếu quỹ và 100 ca két; verify ledger, tiền/lương, bảo toàn và replay đạt. Xem [kết quả](results.md).
4. complete (local; CI theo commit) — form xác nhận ngay sơ đồ POS, không điều hướng Hóa đơn; backend 1.374, frontend 469, Playwright luồng 8 + UI dữ liệu 12 đều đạt; typecheck/build/lint đạt.

## Bổ sung theo yêu cầu: báo cáo và lịch sử nhiều ngày

- User yêu cầu kiểm tra/làm đúng báo cáo và chuẩn bị dữ liệu giả nhiều ngày cho đồ án; chưa dùng doanh số thật. Tiếp tục plan này, giữ bộ SYN-OPS đã có.
- Phạm vi dự kiến: 90 ngày nghiệp vụ gần nhất (Asia/Ho_Chi_Minh), thời điểm/số lượng/món/phương thức/trả hàng ngẫu nhiên có seed cố định để tái lập; chứng từ và các mốc liên quan phải đúng thứ tự, không chỉ sửa createdAt đơn lẻ. Dữ liệu bổ sung nhãn riêng SYN-RPT, không đổi dữ liệu/tài khoản cũ.
- Nghiệm thu báo cáo: thống nhất định nghĩa doanh thu hóa đơn, doanh thu ròng/hoàn, tiền thực thu/chi/cọc, giá vốn và ngày ghi nhận; kiểm bộ lọc, tổng/phân trang, drilldown, xuất file và UI desktop/mobile. Chỉ sửa lỗi có bằng chứng và thêm test hành vi.
- Nghiệm thu seed: backup ngoài Git, rehearsal DB test trước, append có guard/idempotency, có manifest số lượng/ngày/tổng kiểm độc lập; giữ nguyên bộ cũ. Không dùng synthetic làm kết quả đánh giá dự báo trên doanh số thật.

5. complete — thống nhất mốc hóa đơn/trả/tiền/kho; sửa Dashboard trừ trả hàng và đảo giá vốn trả, sửa Hàng hóa/Tổng hợp đảo VOID_RESTORE; test số tiền cụ thể đạt.
6. complete — generator 90 ngày có random seed, hoàn/hủy, cọc, tiền mặt/ngân hàng/ví, ca két, nhập và hao hụt. Integration 3 ngày/replay và guard đạt; audit 90 ngày sau sửa Thu chi đã success.
7. complete (local; CI theo commit) — đã seed dev 890 hóa đơn (01/10–29/12), giữ bản ghi cũ trên 81 bảng; replay không thay 11 bảng chứng từ. Excel/CSV/manifest/ZIP/biểu đồ đã sẵn. Backend cuối 181 tệp/1.379 ca đạt; frontend 470/470, UI thật 42/42 + Playwright 14/14, build/typecheck/lint đạt (0 lỗi/14 cảnh báo cũ). Review và commit/push kết quả; CI theo SHA là bằng chứng từ xa, chưa thử native vật lý/tải lớn hoặc doanh số thật.
