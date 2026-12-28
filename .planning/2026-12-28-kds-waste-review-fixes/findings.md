# Phát hiện và quyết định

- Bộ phân tích cũ chấp nhận dấu chấm như dấu thập phân trong khi tồn dùng định dạng Việt Nam có dấu chấm phân nhóm nghìn.
- Kiểm tồn phía KDS có thể chặn request hợp lệ. API đọc tồn có khóa nên là nơi xác nhận số lượng.
- Với tồn `0.1 + 0.2`, trừ `0.3` để lại số dư dương khoảng `5.55e-17`, khiến cảnh báo hết hàng không khớp với số hiển thị.
- Test audit thành công không bắt được việc di chuyển audit ra ngoài giao dịch. Tái dùng cách mô phỏng lỗi tại `backend/test/orders/order-cancellation.spec.ts`.
- Combo 1 Người trong seed có gà, khoai, dầu và nước. Test cần kiểm tồn từng nguyên liệu sau khi gửi hai phần.
- POS đã có chuẩn hóa dấu tiếng Việt và khoảng trắng. Đưa hàm thuần này vào thư mục dùng chung, giữ API tương thích cho nơi gọi hiện tại.
