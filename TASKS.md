# Nhiệm vụ và bằng chứng

Cập nhật bảng này khi bắt đầu/kết thúc việc nhiều bước. Kế hoạch thí nghiệm dự báo đang được phát triển riêng và sẽ được đưa vào repo cùng tính năng; không chép toàn bộ plan vào đây. `pending` không có nghĩa là đã kiểm thử.

| Nhiệm vụ | Trạng thái | Bằng chứng / bước tiếp theo |
|---|---|---|
| Quy trình chất lượng AI agent | pr_open | [PR #1](https://github.com/pKhanh123/Restaurant-Management/pull/1) chứa hướng dẫn, kiến trúc, task log, Dev Container, worktree script và PR template. VS Code đã mở `/workspace` với trạng thái **Dev Container: Crispy Bite**; Node 24.19.0, MySQL 8.4 healthy, 36 migration trên dev/test, Chromium headless smoke và typecheck đều đạt. Lần tạo đầu bị npm registry `EIDLETIMEOUT`; sau khi thêm volume cache npm/Chromium, rebuild chạy toàn bộ `postCreateCommand` tự động với mã 0. |
| CI typecheck/test/E2E | in_progress | [PR run 48017227402](https://github.com/pKhanh123/Restaurant-Management/actions/runs/48017227402) trên `5bec5e5`: `browser-e2e` đạt, backend lộ 27 test giả định ID seed cố định. Đã chuyển các fixture lấy ID thực, bỏ reset `AUTO_INCREMENT` lặp. Trong Dev Container, backend typecheck và toàn bộ 136 file/1.138 test đạt trên `crispy_bite_test`. Cần CI GitHub xác nhận hai job trên commit mới. |
| Dự báo 7 ngày và gợi ý nhập | in_progress | Đang phát triển ở worktree khác; DB demo synthetic đã chạy, chưa có nguồn bán thật, ML được chọn, API/UI hoặc khoảng 80% |

## Quy trình cho nhiệm vụ mới

1. Ghi mục tiêu, đầu ra và tiêu chí nghiệm thu dưới một dòng mới; chỉ định người hoặc agent phụ trách khi có nhiều người.
2. Gắn link issue/plan nếu công việc kéo dài. Dùng worktree riêng khi làm song song.
3. Khi hoàn thành, ghi bằng chứng test, diff/PR, rủi ro còn lại; chỉ chuyển `complete` khi các tiêu chí đã được kiểm chứng.

## Việc tiếp theo

- [Ruleset của `pKhanh`](https://github.com/pKhanh123/Restaurant-Management/rules/28918956) đang hoạt động: bắt buộc PR và hai check `typecheck-and-test`, `browser-e2e`. Repo hiện không có người duyệt độc lập nên số approval bắt buộc là 0. Theo dõi CI lại sau mỗi commit vào PR.
- Dev Container đã rebuild với cache npm/Chromium và chạy đủ `postCreateCommand`. Backend suite local đã đạt 1.138/1.138 test; theo dõi hai job CI của PR #1 sau khi push bản sửa ID fixture.
- Viết tài liệu nguồn dữ liệu và cách tái lập đánh giá dự báo, rồi chuẩn bị kịch bản demo có ảnh/video.
- Tiếp tục các phase trong plan dự báo; không coi kết quả synthetic là hiệu năng thực tế.
