# Biên bản nâng schema và chạy thử Crispy Bite trên Windows

- Đích: database phát triển `127.0.0.1:3307/crispy_bite_dev`. Sao lưu nhất quán, kiểm thử khôi phục trên MySQL riêng cổng 51973 rồi tắt instance kiểm thử.
- Đã chạy lần lượt đúng 4 file SQL dưới đây. Đối chiếu 76 bảng cũ theo toàn bộ giá trị cột gốc, số dòng và 56 dòng BOM; 5 SKU đã chỉnh giữ nguyên (SP000001, SP000006, SP000007, SP000016, SP000021). Tổng 78 bảng, Prisma diff không còn khác biệt.
- Mặc định `yieldPercent = 100` giữ nguyên định lượng cũ; `OTHER` ở phiếu hao hụt cũ chỉ là mặc định, không suy lại lý do. Không gán các phiếu cũ vào phiên két hay ghi lịch sử giá/tồn mới cho đơn cũ.
- Client Prisma 5.22.0 từ schema trùng hash, cài vật lý riêng trong backend local; kiểm 9 model. DLL dùng chung đang được Windows giữ nên không ghi đè DLL đó.

## SQL đã áp (SHA-256)
- `20261223110000_recipe_yield_percent`: `27547ab7b526405c1b6890362a0ac75545b6c1ee2a25e6341651a75f5e35e41e`.
- `20261224113000_cash_drawer_shifts`: `4adabe80290b07ded398425066484835771ad0ac37ea52b7a9092668f076d97b`.
- `20261224152000_order_finished_stock_ledger`: `c0e459ec2d79e2f58037674e5b42a4ae5025854cbaee4d75b3255d4ea9a97012`.
- `20261224153000_order_pricing_snapshot`: `835b48d43bacce9f19a0f2dfa3a82e5ce70a6848e9992c1615138195600839ab`.

## Xem thử
- Web: http://127.0.0.1:8081/ . Backend: http://127.0.0.1:4000/health . Chỉ mở được từ máy Windows này.
- Health, API danh mục (27 món), web, tệp bundle và bắt tay Socket.IO đều HTTP 200. Chrome: giao diện hiển thị, đọc API danh mục cùng nguồn local (tự nạp danh mục).
- Đây là chế độ xem thử: **tắt tác vụ tự động hủy đơn quá hạn**. Không chạy kiểm thử ghi dữ liệu, không đổi tài khoản/mật khẩu.

## Sao lưu và dấu vết
- Giữ riêng byte backup và biên bản trong `C:/Users/My_PC/AppData/Local/crispy-dev-backup-20261224-171202-a85cca51`. Không đưa tệp dữ liệu vào repo.
- SHA-256 backup: `0ec6ab9a580a8ef70e61ff6ce50aa76a9dcb38fc87202d8d47caecdd81b04971`. Biên bản checkpoint `DEV-SCHEMA-APPLY-JOURNAL.json`: `bd55579d8dbf072c547d7c21c00b9199c0e50a636e2601f14733550e4a550888`.
- Cơ sở DEV đã không có `_prisma_migrations` trước khi làm. Không tạo/ghi giả lịch sử, không chạy migrate deploy/seed/reset. **Không chạy lại migrate deploy trên database này trước khi có kế hoạch xây lại lịch sử migration an toàn.**
- Không commit, push hay triển khai. Các kết quả trên không thay cho hồi quy backend/Playwright toàn phần.
