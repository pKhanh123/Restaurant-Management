# Crispy Bite: cập nhật luồng vận hành ngày 24/12

## Thay đổi
- Nối hóa đơn, giao dịch thanh toán, sổ quỹ và phiên két; liên kết chứng từ đặt bàn, cọc, hoàn tiền, trả hàng và nhập hàng theo ID nguồn. Cọc áp vào hóa đơn không được tính thành một lượt thu mới.
- Đồng bộ thao tác POS, Bếp và sổ quỹ; mặc định thu trước khi gửi bếp. Thao tác trả sau vẫn yêu cầu người có quyền duyệt. Các màn hình giữ bản nháp khi phải tải lại dữ liệu.
- Lưu bằng chứng giá bán và ưu đãi ở lúc chốt đơn; trả hàng dựa vào số lượng tồn thành phẩm đã ghi nhận khi bán, không suy lại từ cấu hình hiện tại.
- Nối hồ sơ khách hàng, bảng lương, báo cáo và chứng từ nguồn; phân quyền theo màn hình và API. Mô phỏng nhập hàng chỉ đọc, không tạo phiếu hoặc thay dữ liệu kho.

## Triển khai schema
Hai migration mới chỉ bổ sung cột theo dõi tồn thành phẩm khi bán/hoàn và bảng bằng chứng giá. Không tự bổ sung dữ liệu lịch sử cho các đơn cũ. Đối với database đã sử dụng hoặc không có lịch sử Prisma, hãy sao lưu và thử khôi phục trên một database riêng, so sánh schema hiện tại với schema đích và chỉ áp phần đã xác minh. Không chạy seed, reset hay dùng `prisma migrate deploy` một cách máy móc trên database lệch lịch sử.

## Xác minh
- Kiểm kiểu backend/frontend, build backend và xuất web đã đạt ở bản ghép. Khôi phục và áp thử schema trên database cách ly; so sánh lại dữ liệu gốc và công thức món trước/sau.
- Chạy thử danh mục qua HTTP và Chrome. Kết quả hồi quy toàn bộ backend và Playwright cần được đối chiếu với lần chạy cuối và CI của đúng commit; không coi các ca kiểm riêng là xác nhận toàn bộ.
