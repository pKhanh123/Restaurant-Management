# Rà soát giao diện và logic bằng Playwright, 25/12/2026

## Phạm vi và môi trường

- Snapshot code: `06d02e8` trước sửa, nhánh `codex/portable-operational-ui-20261215`.
- Build backend và Expo web hiện tại; Chrome hệ thống; Playwright desktop và mobile.
- MySQL 8.4 instance tạm chỉ bind `127.0.0.1:3318`, các schema `crispy_bite_test`, `crispy_bite_browser_extended_test`, `crispy_bite_account_lock_test` và `crispy_bite_forecast_demo`. Dữ liệu seed và `SYN-` là mô phỏng. API E2E dùng cổng riêng `4022`.
- Không kiểm thử trên database dev hoặc doanh số vận hành thật.

## Lỗi xác nhận và sửa

| Mức độ | Vị trí | Bằng chứng | Sửa |
|---|---|---|---|
| Giao diện mobile | Nhật ký hệ thống, thẻ bản ghi ở 393 px | Tên “Người thực hiện” tràn khỏi mép phải thẻ. Playwright đo bounding box thất bại trên Desktop Chrome và Mobile Layout trước sửa; ảnh và trace lưu local trong `.local-tools/e2e-audit-evidence/`. | Xếp nhãn sự kiện và tác nhân theo cột ở màn hẹp, cho tên co và xuống dòng trong thẻ. Ca đo bounding box đạt ở 320/393 px; ảnh sau sửa lưu cùng thư mục. |

## Kết quả kiểm tra

- Suite Playwright standard: 122 đạt, 4 ca khóa tài khoản được cấu hình bỏ qua.
- Suite extended: 12/12 đạt, gồm trạng thái thanh toán–phục vụ, hủy một phần món, giao ca, tải báo cáo, đồng bộ bàn–bếp, Layout A và dự báo demo.
- Ca khóa tài khoản trên schema test seed riêng: 4/4 đạt.
- Lượt quét mọi tab chính Admin/Thu ngân/Bếp ở 320, 393 và 1440 px: 18/18 đạt sau sửa; không thấy JavaScript exception, API 5xx hoặc tràn ngang toàn trang. Ca tên tác nhân dài cố định: 4/4 đạt.
- Frontend và backend typecheck đạt; frontend 442/442 test gồm màn Nhật ký; frontend lint 0 lỗi, 13 cảnh báo ở file khác. Suite backend toàn phần trên MySQL test riêng: 169/169 file, 1.321/1.321 test đạt.

## Giới hạn

- Các ca E2E trên kiểm tra giao diện web và dữ liệu mẫu; không suy ra chất lượng dữ liệu hoặc logic trên doanh số thật.
- Không có lỗi logic mới tái hiện được trong các luồng Playwright đã chạy. Các nhánh chức năng ngoài ca test và ứng dụng native chưa được kiểm chứng.
- Ảnh/trace lỗi nằm trong `.local-tools` local và không được đưa vào Git.
