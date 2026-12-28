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
