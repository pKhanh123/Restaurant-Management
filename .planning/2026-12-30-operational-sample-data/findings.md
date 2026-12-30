# Phát hiện

## Rà báo cáo/lịch sử nhiều ngày

- Bộ bàn giao local có thêm biểu đồ overview.png dựng từ manifest bằng matplotlib; đã xem ảnh, ngày và đơn vị đọc rõ, thể hiện biến động hóa đơn gốc/thuần và số đơn. Nhãn synthetic và seed nằm ngay trên biểu đồ; không suy ra độ chính xác dự báo từ hình này.

- Lỗi mới được audit lịch sử phát hiện: query Thu chi prepared lặp ngày với nhiều họ nguồn và khoảng 1.000 khoản lịch sử có thể mất kết nối voucher ở tổng/facet, bỏ chi thủ công trong khi dòng chi tiết còn có. Reproduce cả dev và clone, đổi 01/10→16/10→01/10. Fixture nhỏ hoặc thiếu họ nguồn không phát hiện, đã thêm regression với nguồn nhập/trả/lương/cọc và 1.000 khoản ngoài kỳ.
- Trên clone, baseline ngày 16/10 cho chi 173.880 thay vì 223.880 và 14 khoản bị báo chưa đối soát; tắt derived_merge theo statement cho chi 223.880 và đối soát đủ. Chỉ dùng SET_VAR trong các truy vấn Cashflow, không đổi global/session pool hoặc dữ liệu. Tham khảo lớp lỗi CTE/prepared được MySQL ghi nhận tại https://bugs.mysql.com/bug.php?id=121826; chưa khẳng định đây là cùng bug vendor. Bằng chứng chính là regression và audit trên bộ nguồn thực tế.

- Đã xem ảnh Dashboard mobile thật với bộ lịch sử: KPI gốc/trả/thuần đọc được, không đè nhau; chọn ngày và công cụ xuất còn nằm trong viewport. UI audit 42 kiểm tra desktop/mobile đã qua, có 10 workbook xuất từ API thật. Cần giữ rõ Top món là số phần/tiền hàng gốc trước trả.

- Phát hiện sai công thức: Dashboard chưa trừ giá trị phiếu trả trong ngày và chưa đảo giá vốn SALES_RETURN; Hàng hóa/Tổng hợp chưa trừ VOID_RESTORE khỏi netSalesCogs. Đã bổ sung công thức và test đối chiếu ngày trả khác ngày hoàn tiền. Giữ totalRevenue là tổng hóa đơn để không đổi ngầm định nghĩa KPI cũ, thêm salesReturnValue/netRevenue trên UI/PDF.
- resolveBusinessWindow đã chặn ngày không tồn tại và dùng [from,to) UTC+7, nên không cần tạo sửa lỗi ngày giả. API/Sales giữ paidAt, returns giữ returnedAt, cash giữ confirmedAt/completedAt.
- Bộ lịch sử chỉ chạy qua guard local/test; dùng danh mục/quỹ SYN-RPT riêng. Cần lùi mốc kích hoạt Sổ quỹ trong môi trường mẫu về trước lịch sử (metadata được lưu audit), giữ số dư/tài khoản/chứng từ cũ. Retime chỉ các bản ghi fixture mới cùng quan hệ; không nới API posting/backdate vận hành.

- Dashboard đang tính hóa đơn đã thu theo paidAt; vận hành theo createdAt; Cuối ngày SALES có dòng hoàn theo returnedAt, CASHFLOW dùng chứng từ thu/chi và không tính áp cọc thành tiền mới. Cần giữ các định nghĩa tách biệt, không đánh đồng doanh thu với dòng tiền.
- Bộ SYN-OPS trước chỉ phát sinh tại thời điểm chạy, không có phân bố lịch sử. Sẽ bổ sung bộ SYN-RPT nhiều ngày, các mốc đơn/chứng từ/kho phải đi cùng nhau, có random tái lập.
- Đang kiểm tra Dashboard giá vốn/lợi nhuận và ngày không tồn tại; chưa kết luận lỗi khi chưa có test đối chiếu.

- Seed cũ chỉ khoảng 20 mẫu và có deleteMany toàn bộ InventoryTransaction/AuditLog; không dùng cho yêu cầu bổ sung.
- DB local đã 45 migration, 28 hóa đơn mẫu. Sổ quỹ chưa kích hoạt; cần khởi tạo một lần để có chứng từ thu/chi. Quỹ mới dùng nhãn SYN-, không thay mật khẩu/quyền tài khoản cũ.
- Giao dịch hoàn tất dùng domain services để có ledger kho/tiền/hoa hồng. Cấu hình chung ít bản ghi; lương/hoa hồng mục tiêu 100 dòng nghiệp vụ.
- Chỉ synthetic, không đánh giá dự báo bằng mẫu mới như doanh số thật. Bảng nguồn dự báo vận hành vẫn cần người quản trị xác nhận riêng.
