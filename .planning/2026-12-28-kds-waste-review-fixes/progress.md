# Nhật ký tiến độ

## 2026-12-28

- Đã rà soát trên bản làm việc gốc và tái hiện ba trường hợp bằng dữ liệu giả.
- Tạo nhánh cô lập từ `551100f`. Đã xác định đúng nhóm mã và test cần chụp baseline.
- MySQL 8.4.13 có binary cục bộ. Chọn tạo thư mục dữ liệu mới riêng cho tác vụ và sử dụng bộ dependency cục bộ cho kiểm tra.

## Tiếp tục phiên sau

Mở worktree `.worktrees/kds-waste-review-fixes-20261228`. Đọc kế hoạch ở thư mục này và chạy `git log --oneline -8` để xem các commit đã xong. Chỉ chạy test tích hợp khi instance MySQL riêng đã được xác minh.

- Commit `9b456a7` mở kế hoạch, `662eb88` ghi baseline gồm tám file đã rà soát.
- Đã sửa nhập số theo định dạng Việt Nam và bỏ kiểm tồn từ dữ liệu cũ trong form. 18/18 test số lượng, typecheck và lint frontend đạt. Đã viết ca Playwright nhập thêm 5 kg trong khi form đang hiện tồn 5 kg, chờ chạy trên MySQL test.
- MySQL test lắng nghe loopback cổng 51965. Sửa phép xác minh đường dẫn máy chủ bằng chế độ đọc raw của mysql CLI trước khi tạo schema.

- Backend build, lint và tích hợp hao hụt 10/10 đạt. Có test tồn lẻ về 0, báo hết, từ chối vượt dung sai và hoàn tác khi audit lỗi.
- Lượt MySQL đầu dừng ở seed quá 30 giây. Đã xác minh lại đúng thư mục MySQL dùng một lần, điều chỉnh đồng bộ ghi đĩa cho instance test và chạy lại với hook timeout 90 giây. Không đổi cấu hình máy chủ vận hành.

- Playwright 8/8 trên Chrome desktop và mobile (28 giây). Kiểm tồn cả bốn dòng BOM, tìm kiếm có khoảng trắng lặp, gửi đúng 1.500 gram và 1,5 kg, vượt tồn trả 409, nhập 5 → 10 kg trong khi form còn hiện 5 kg rồi ghi 8 kg thành công.
- Vitest frontend 460/460 (114 file), typecheck hai workspace, lint mã thay đổi, build backend/web, quy tắc Playwright 6/6 và git diff --check đều đạt. Suite MySQL đầy đủ chạy trên schema tích hợp tách khỏi schema trình duyệt; kết quả ghi trong bước bàn giao.

## Bàn giao local

- `9b456a7` ghi task và plan. `662eb88` chụp baseline. `c04296b` sửa số lượng và tồn cũ phía KDS. `9315c62` sửa trạng thái hết tồn và kiểm chứng audit. `3256fa1` dùng chung tìm kiếm và kiểm chứng đủ BOM.
- Toàn bộ backend đạt 1.341/1.341 test trong 170 file (504,82 giây). Suite hao hụt riêng đạt 10/10. Frontend đạt 460/460 trong 114 file. Playwright hao hụt đạt 8/8 ở hai project, quy tắc đích chạy test đạt 6/6.
- Kiểm tra lại bằng `tsc --noEmit` ở hai workspace, ESLint trên mã thay đổi, Expo export web, backend build và `git diff 551100f --check`.
- MySQL 8.4.13 test riêng chạy ở 127.0.0.1:51965 với 41 migration mỗi schema. Dùng `crispy_bite_waste_review_test` cho Vitest và `crispy_bite_waste_browser_test` cho Playwright ở HTTP 51966. Đã đóng hai cổng sau khi chạy. Giữ dữ liệu mẫu và kết quả backend trong `.local-tools/kds-waste-review-db-20261228/`.
- Kiểm tra bản làm việc gốc vẫn ở `551100f` với đúng danh sách thay đổi ban đầu. Con trỏ `.planning/.active_plan` được tạo riêng trong worktree này để mở lại kế hoạch.
- Chưa xác minh CI GitHub hoặc bàn phím ứng dụng native. Kết quả Playwright mobile là bố cục web.
