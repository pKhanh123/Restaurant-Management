# Nhiệm vụ và bằng chứng

Cập nhật bảng này khi bắt đầu/kết thúc việc nhiều bước. Chi tiết thí nghiệm dự báo nằm trong [plan riêng](.planning/2026-12-07-restaurant-demand-forecast/task_plan.md); không chép toàn bộ plan vào đây. `pending` không có nghĩa là đã kiểm thử.

| Nhiệm vụ | Trạng thái | Bằng chứng / bước tiếp theo |
|---|---|---|
| Quy trình chất lượng AI agent | pr_open | [PR #1](https://github.com/pKhanh123/Restaurant-Management/pull/1) chứa quy trình. VS Code đã mở `/workspace` với trạng thái **Dev Container: Crispy Bite**; Node 24.19.0, MySQL 8.4 healthy, 36 migration trên dev/test, Chromium headless smoke và typecheck đều đạt. Lần tạo đầu bị npm registry `EIDLETIMEOUT`; sau khi thêm volume cache npm/Chromium, rebuild chạy toàn bộ `postCreateCommand` tự động với mã 0. |
| CI typecheck/test/E2E | verified | [PR CI `48215532762`](https://github.com/pKhanh123/Restaurant-Management/actions/runs/48215532762) trên `db2b77b` đạt cả hai job; PR #1 `clean`, base `pKhanh`, chưa merge. Dev Container đạt typecheck backend, 136/136 file và 1.138/1.138 test trên database test riêng; lint 0 lỗi. [Ruleset `pKhanh`](https://github.com/pKhanh123/Restaurant-Management/rules/28918956) yêu cầu PR và hai check. |
| Dự báo 7 ngày và gợi ý nhập | in_progress | Dev Container đã tạo DB `crispy_bite_forecast_demo` riêng: 3.344 đơn `SYN-` hoàn tất, 21 hủy, 14 trả, 224 ngày/7 món. Script một lệnh chạy ML WAPE test 0,424502 so với baseline 4 tuần 0,439264, xuất 49 dự báo và 7 gợi ý nguyên liệu mô phỏng; chạy lại không nhân đôi đơn. `crispy_bite_dev` vẫn 0 đơn. Mendeley ngoài repo là đánh giá phương pháp riêng. API/UI và đánh giá trên doanh số thật vẫn chưa có. |
| Sửa định dạng phần mô tả cấu trúc bảng dữ liệu trong báo cáo | complete | Đã tạo `Bao-cao-thay-the-mo-ta-cau-truc-bang-du-lieu-chi-tiet.docx`: bảng danh sách tổng hợp và 76 bảng thuộc tính 5 cột, đủ 1.297 trường/quan hệ theo `backend/prisma/schema.prisma`. Bổ sung model `OrderItemCancellation` và 8 trường/quan hệ thiếu trong báo cáo gốc; thay 312 mô tả chung chung bằng diễn giải cụ thể. Prisma model không khai báo phương thức thành viên nên ghi rõ không áp dụng bảng phương thức. Xuất PDF 70 trang bằng Word, kiểm tra từng trang qua ảnh tổng quan và trang mẫu chi tiết; kiểm tra bố cục tự động không thấy trang trắng, tràn lề hay tiêu đề bảng đứng riêng. Khi ghép vào báo cáo gốc cần cập nhật số thứ tự các bảng phía sau. |
| Lưu toàn bộ thay đổi hiện tại lên GitHub | pushed | Đã push 40 file trong commit `1a73bb1` lên nhánh `codex/repo-snapshot-2026-12-09`, gồm tài liệu ghi nhớ repo và báo cáo Word. File khóa Word/bytecode bị loại khỏi Git. Typecheck backend/frontend đạt; lint 0 lỗi (backend 1 cảnh báo, frontend 8 cảnh báo); 12/12 test dự báo TypeScript và 338/338 test frontend đạt; Python compile đạt. Python ML test chưa chạy do thiếu `scikit-learn`; backend DB suite và Playwright chưa chạy tại máy này vì không có `TEST_DATABASE_URL` và Docker daemon chưa hoạt động. Chờ CI GitHub cho commit cuối cùng trước khi coi là kiểm chứng từ xa. |

## Quy trình cho nhiệm vụ mới

1. Ghi mục tiêu, đầu ra và tiêu chí nghiệm thu dưới một dòng mới; chỉ định người hoặc agent phụ trách khi có nhiều người.
2. Gắn link issue/plan nếu công việc kéo dài. Dùng worktree riêng khi làm song song.
3. Khi hoàn thành, ghi bằng chứng test, diff/PR, rủi ro còn lại; chỉ chuyển `complete` khi các tiêu chí đã được kiểm chứng.

## Việc tiếp theo

- Dev Container đã rebuild với cache npm/Chromium và chạy đủ `postCreateCommand`; cần mạng ổn định cho lần tải đầu trên máy mới. PR CI đã xanh trên `db2b77b`; chờ review và merge theo quy trình.
- README đã có lệnh tái lập baseline Mendeley và demo Docker đơn `SYN-` → ML → gợi ý nhập. Chuẩn bị API/UI và kịch bản demo có ảnh/video sau khi đặc tả dữ liệu vận hành.
- Tiếp tục các phase trong plan dự báo; không coi kết quả synthetic là hiệu năng thực tế.
