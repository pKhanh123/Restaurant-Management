# Hướng dẫn AI agent trong repository

Áp dụng cho toàn bộ repository. Yêu cầu cụ thể của người dùng luôn được ưu tiên. Đọc [ARCHITECTURE.md](ARCHITECTURE.md) và [TASKS.md](TASKS.md) trước khi thay đổi nhiều module.

## Trước khi sửa

1. Chạy `git status --short` và đọc phần code, schema, test liên quan. Giữ nguyên thay đổi chưa commit của người khác.
2. Với nhiệm vụ nhiều bước, ghi mục tiêu, tiêu chí nghiệm thu và trạng thái vào `TASKS.md`; nếu đã có plan chi tiết trong `.planning/`, tiếp tục plan đó thay vì tạo bản trùng.
3. Khi nhiều agent cùng làm hoặc công việc có rủi ro xung đột, dùng worktree riêng qua `scripts/new-agent-worktree.ps1`. Worktree mới lấy từ commit hiện tại; thay đổi chưa commit trong worktree gốc không tự đi theo.

## Khi triển khai

- Theo ranh giới `backend/src/modules`, `frontend/src/features`, `frontend/src/api`; thay đổi schema bằng Prisma migration. Không sửa dữ liệu thật để làm cho test qua.
- Không dùng `.env`, token, dữ liệu khách hàng, hoặc bí mật trong commit, log hay ảnh demo. Dữ liệu `SYN-` trong `crispy_bite_forecast_demo` là **mô phỏng**; không báo cáo sai số của nó như kết quả trên doanh số thật.
- Với thay đổi nghiệp vụ, thêm hoặc cập nhật test kiểm tra hành vi có ý nghĩa. Test dùng `TEST_DATABASE_URL` trỏ đến database test riêng; không chạy reset/truncate trên database dev hoặc demo.
- Khi sửa giao diện, kiểm tra màn hình liên quan và chạy Playwright cho luồng bị ảnh hưởng khi có môi trường E2E. Lưu ảnh/trace của lỗi để review; không coi ảnh chụp là bằng chứng logic nghiệp vụ.

## Trước khi bàn giao

1. Chạy typecheck và test liên quan; nếu có MySQL test, chạy suite backend. Chạy lint và Playwright khi thay đổi chạm tới những phần đó. Lệnh chuẩn trong `package.json` và `README.md`.
2. Xem `git diff --check`, `git diff --stat`, `git diff`, và `git status --short` để thấy cả file chưa được Git theo dõi. Gỡ thay đổi ngoài phạm vi, nhưng không xóa công việc có sẵn của người khác.
3. Cập nhật `TASKS.md` và plan đang hoạt động với kết quả thực tế. Báo rõ file đã sửa, lệnh đã chạy, kết quả và phần chưa kiểm chứng. CI phải xanh trên GitHub trước khi coi là đã kiểm chứng từ xa.

## Hành động cần người duyệt

Chuẩn bị kết quả có thể review trước khi yêu cầu duyệt cho xóa/reset dữ liệu không thể phục hồi, force push, merge hoặc triển khai production, di chuyển bí mật, và thay đổi quyền truy cập. Không cần hỏi lại cho thao tác đọc, sửa có thể hoàn tác, chạy test trên database test, hoặc việc người dùng đã cho phép rõ trong cuộc trò chuyện.
