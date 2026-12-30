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
