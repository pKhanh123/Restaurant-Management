# Biên bản cập nhật 8 bản vá Crispy Bite

- Cập nhật thư mục mã chính Windows `D:/Du An/Restaurant-Management`; nhánh `codex/portable-operational-ui-20261215`, HEAD `a89fa3f99e81906e9690875ef54d928eeac88c21` giữ nguyên. Không tạo commit.
- Áp 97 tệp (63 tệp có bản gốc và 34 tệp mới), đối chiếu hash từng tệp với bản vá dự kiến. Hai tệp migration nằm trong số này. Không có xung đột với phần chỉnh sửa có sẵn.
- 1.159 tệp Git theo dõi hoặc chưa theo dõi, ngoài phạm vi bản vá, giữ nguyên theo hash trước/sau. Không sao chép tệp .env, bí mật, thử nghiệm QA riêng, dữ liệu hay thư viện phụ thuộc.
- Git dry-run và kiểm tra đảo bản vá đạt; `git diff --check` không báo lỗi.
- TypeScript backend và frontend đều đạt trên bản sao nguồn trùng nội dung được áp, không chứa 3 chỉnh sửa mock QA riêng. Kết quả 427/427 frontend ghi trong biên bản QA thuộc bản sao có 3 mock; không tính là đã chạy đủ ca trên thư mục chính. Chưa xác nhận backend và Playwright toàn phần trên bản ghép.
- Build backend và Expo web export đã đạt trong bản sao QA trước khi áp; không khởi chạy ứng dụng trong lần cập nhật này.

## Phạm vi
Khách hàng; chứng từ nhà cung cấp; tồn thành phẩm; báo cáo truy chứng từ; truy vết chi lương; mô phỏng nhập hàng chỉ đọc; bằng chứng giá/ưu đãi; đồng bộ đơn hàng, sổ quỹ, đặt bàn và trả hàng.

## Điều kiện trước khi chạy phiên bản mới
**Không khởi động lại app với schema cũ.** Chỉ đưa hai tệp migration vào mã nguồn; chưa chạy các lệnh migration:
1. `20261224152000_order_finished_stock_ledger`
2. `20261224153000_order_pricing_snapshot`

Chưa đụng cơ sở dữ liệu, chưa chạy seed hay reset, chưa push/merge/triển khai. Bước tiếp theo: sao lưu DB và xác nhận đích, rồi kiểm migration và hồi quy trên database cách ly trước khi cập nhật database sử dụng.

## Bản sao và khôi phục
- Thư mục bản sao trước khi áp: `D:/Du An/.crispy-bite-local/backup-eight-local-2026-12-24T100433600Z-6ce8a0`.
- `BACKUP-MANIFEST.json` ghi hash trước/sau, `NEW-FILES.txt` liệt kê tệp mới; `original/` chứa bản gốc cho mọi tệp được sửa.
- Chỉ dùng `ROLLBACK.cjs` khi được yêu cầu hoàn tác. Nó kiểm tra mọi tệp chưa thay đổi sau khi áp, khôi phục các bản gốc và chuyển tệp mới vào bản sao thay vì xóa.
- SHA-256 bản vá tổng: `0caaba79821df5a50eafba039e04c4c6140d220ad9cf78ef5dc30bfbfa00a6b7`.
