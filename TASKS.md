# Nhiệm vụ và bằng chứng

Cập nhật bảng này khi bắt đầu/kết thúc việc nhiều bước. Kế hoạch thí nghiệm dự báo đang được phát triển riêng và sẽ được đưa vào repo cùng tính năng; không chép toàn bộ plan vào đây. `pending` không có nghĩa là đã kiểm thử.

| Nhiệm vụ | Trạng thái | Bằng chứng / bước tiếp theo |
|---|---|---|
| Quy trình chất lượng AI agent | local_ready | Hướng dẫn, kiến trúc, task log, Dev Container, worktree script, PR template đã tạo; cấu hình JSON/YAML/PowerShell hợp lệ, lint/typecheck hai workspace đạt, `git diff --check` đạt. Chưa boot Dev Container vì máy hiện không có Docker. |
| CI typecheck/test/E2E | local_only | `.github/workflows/ci.yml` gồm 2 job, E2E dùng DB `_test`; Playwright nhận 36 ca kiểm tra. Frontend 338 test và backend smoke 11 test đã đạt ở lượt trước; toàn bộ backend suite, E2E và CI trên GitHub chưa xác minh xanh. |
| Dự báo 7 ngày và gợi ý nhập | in_progress | Đang phát triển ở worktree khác; DB demo synthetic đã chạy, chưa có nguồn bán thật, ML được chọn, API/UI hoặc khoảng 80% |

## Quy trình cho nhiệm vụ mới

1. Ghi mục tiêu, đầu ra và tiêu chí nghiệm thu dưới một dòng mới; chỉ định người hoặc agent phụ trách khi có nhiều người.
2. Gắn link issue/plan nếu công việc kéo dài. Dùng worktree riêng khi làm song song.
3. Khi hoàn thành, ghi bằng chứng test, diff/PR, rủi ro còn lại; chỉ chuyển `complete` khi các tiêu chí đã được kiểm chứng.

## Việc tiếp theo

- Chạy CI từ remote và xử lý kết quả thực tế; sau khi xanh mới đặt `typecheck-and-test` và `browser-e2e` làm status check bắt buộc trong GitHub ruleset, yêu cầu PR review nếu có người duyệt độc lập.
- Viết tài liệu nguồn dữ liệu và cách tái lập đánh giá dự báo, rồi chuẩn bị kịch bản demo có ảnh/video.
- Tiếp tục các phase trong plan dự báo; không coi kết quả synthetic là hiệu năng thực tế.
