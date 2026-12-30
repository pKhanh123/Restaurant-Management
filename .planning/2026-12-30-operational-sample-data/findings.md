# Phát hiện

- Seed cũ chỉ khoảng 20 mẫu và có deleteMany toàn bộ InventoryTransaction/AuditLog; không dùng cho yêu cầu bổ sung.
- DB local đã 45 migration, 28 hóa đơn mẫu. Sổ quỹ chưa kích hoạt; cần khởi tạo một lần để có chứng từ thu/chi. Quỹ mới dùng nhãn SYN-, không thay mật khẩu/quyền tài khoản cũ.
- Giao dịch hoàn tất dùng domain services để có ledger kho/tiền/hoa hồng. Cấu hình chung ít bản ghi; lương/hoa hồng mục tiêu 100 dòng nghiệp vụ.
- Chỉ synthetic, không đánh giá dự báo bằng mẫu mới như doanh số thật. Bảng nguồn dự báo vận hành vẫn cần người quản trị xác nhận riêng.
