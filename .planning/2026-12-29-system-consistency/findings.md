# Bằng chứng và quyết định

- Baseline `2821e1b`; dirty ban đầu chỉ gồm TASKS và báo cáo review do phiên trước tạo. Giữ và đưa vào bàn giao.
- Review đầy đủ ở `../2026-12-29-system-consistency-review.md`.
- Ponytail không được cài local; đã tìm/read upstream `SuperCodeAgents/ponytail-skill/skills/ponytail/SKILL.md` và `dietrichgebert/ponytail/skills/ponytail-review/SKILL.md`. Áp dụng bản hướng dẫn đã đọc, không chạy script từ skill.
- Phần tài khoản/security là thay đổi quyền do user đã chỉ định; chỉ triển khai API/UI, không sửa tài khoản DB vận hành.
- Windows có MySQL 8.4 binary, có thể tạo instance loopback độc lập cho test.

## Kết quả rà soát sau triển khai

| Phát hiện | Kết quả |
|---|---|
| F01 bếp/kho | Xuất trước PREPARING hoặc thu trước, đánh dấu một lần; khóa nguyên liệu chống hai đơn cùng dùng tồn. Thông báo sau commit. |
| F02 đơn trả trước | Dừng phục vụ bằng phiếu hoàn có chứng từ và idempotency; hoàn cả phí giao, giải phóng bàn/voucher, đảo hoa hồng. Báo cáo giữ khoản thu gốc và khoản trả để không âm doanh số giả. |
| F03 hủy món đang làm | Quyết định theo dòng; nhập lại từ snapshot xuất, ghi hao hụt từ lượng đã xuất mà không trừ hai lần. Lịch sử thiếu provenance bị chặn khi chọn hỗn hợp. |
| F04 quá hạn | Loại trừ đơn giao/trả sau; kiểm lại dưới khóa; giới hạn phút nguyên 1–1440. |
| F05 giới hạn đăng nhập | IP từ Express/socket, không trực tiếp tin x-forwarded-for. Hạ tầng proxy thực tế chưa được kiểm chứng. |
| F06 UI hủy | Hóa đơn dùng cùng điều kiện API cho mọi loại đơn; có quyết định tồn ở các caller. |
| F07 tài khoản | Admin cấp/đổi quyền/reset, nhân viên tự đổi mật khẩu cũ; thu hồi phiên/socket, giữ Admin cuối, audit không chứa bí mật. |
| F08 dự báo | Baseline 4 tuần đọc bán ròng thực trong DB, loại SYN; nối snapshot lịch/hàng đang về/lead time do Admin xác nhận. Không tuyên bố ML đã được đánh giá thực tế. |
| F09 native | CSV/XLSX lưu và chia sẻ qua Expo; PDF báo cáo có summary, phạm vi trang và metadata. Đã test mock, chưa thử thiết bị. |
| F10 accessibility | Field liên kết helper/error bằng aria-describedby và trạng thái invalid trên web. |
| F11 tài liệu | Cập nhật kiến trúc, README, kế hoạch dự báo, đánh dấu ghi chú lịch sử và hợp đồng Swagger. |

## Rà Ponytail

- Dùng chung helper xử lý kho cho hai luồng hủy; tái sử dụng phiếu trả, Sổ quỹ, audit, BOM và báo cáo hiện có.
- Không thêm dependency/lockfile, không đổi VAT, không đổi dữ liệu vận hành để test qua.
- Kiểm caller thanh toán trước/sau, bàn/Hóa đơn, socket, báo cáo và forecast; bổ sung test hành vi tranh chấp, retry và đối soát.
- Ba migration chỉ chạy trên DB test biệt lập; backfill marker chỉ từ chứng từ AUTO_DEDUCT có thật, không suy đoán.
