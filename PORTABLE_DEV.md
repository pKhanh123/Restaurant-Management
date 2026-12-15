# Làm tiếp Crispy Bite trên máy khác

Nhánh `codex/portable-crispy-bite-20261215` giữ bản ứng dụng đã kiểm thử ở `c4ca3db`. Đây là nhánh làm việc, không phải bản release. Nhánh này không tự đồng bộ sang repository cộng tác. Không có cơ sở dữ liệu, file `.env` thật hoặc phiên đăng nhập từ máy cũ.

## Nếu máy mới chưa có repository

```sh
git clone --branch codex/portable-crispy-bite-20261215 https://github.com/pKhanh123/Restaurant-Management.git
cd Restaurant-Management
```

Nếu đã clone, hãy cất/commit thay đổi đang dở trước rồi chạy:

```sh
git fetch origin
git switch --track origin/codex/portable-crispy-bite-20261215
```

Nếu nhánh local đã có: dùng `git switch codex/portable-crispy-bite-20261215` và `git pull --ff-only`. Nếu đã sửa trên hai máy, đọc khác biệt và hợp nhất có chủ đích; không force push. Chỉ push nhánh làm việc này, không push tag hoặc `main` để chuyển máy.

## Khởi động và kiểm thử

- Có Docker + VS Code Dev Containers: mở repository, chạy **Dev Containers: Reopen in Container**. Cấu hình repo chuẩn bị Node 24, MySQL dev/test và Chromium. Xem [README](README.md) để khởi động backend/frontend. Seed chỉ trên database dev riêng, không chạy trên database thật.
- Không dùng Docker: làm theo [README](README.md); sao chép `.env.example` thành `.env` **trên máy đó**, cấu hình một MySQL dev và một MySQL test độc lập cùng JWT_SECRET riêng, rồi áp Prisma migration. Không dùng lại URL localhost của máy cũ để nghĩ rằng database cũ đi theo Git.
- Báo cáo, audit và menu sạch đã được nghiệm thu trên local; xem [biên bản bản gần nhất](.planning/2026-12-15-bao-cao-nhat-ky-ten-mon/progress.md). GitHub không chuyển các đơn hàng mẫu đang nhập ở bản local. File dữ liệu hoặc dump, nếu cần chuyển, là một việc riêng ngoài Git.
