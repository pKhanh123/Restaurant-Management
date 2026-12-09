# Kiến trúc Crispy Bite

## Toàn cảnh

```mermaid
flowchart LR
  Guest[Khách đặt món / đặt bàn] --> UI[Expo React Native + Web]
  Staff[Thu ngân / Bếp / Quản trị] --> UI
  UI -->|REST + JWT| API[Express API]
  UI <-->|Socket.IO| API
  API --> Modules[Modules nghiệp vụ]
  Modules --> Prisma[Prisma Client]
  Prisma --> DB[(MySQL 8.4)]
```

Monorepo npm workspaces gồm `backend/` và `frontend/`. `backend/src/app.ts` ghép các REST router, xử lý lỗi, Swagger và frontend web build nếu có. `backend/src/server.ts` mở HTTP + Socket.IO và scheduler. `backend/src/config/env.ts` kiểm tra biến môi trường bằng Zod; `backend/src/config/prisma.ts` tạo Prisma client. Schema và migrations nằm trong `backend/prisma/`.

## Ranh giới chính

| Phần | Nguồn code | Trách nhiệm |
|---|---|---|
| Backend API | `backend/src/modules/<domain>/` | Route, controller, service, schema và logic của từng nghiệp vụ |
| Auth/role | `backend/src/middlewares/` | JWT và phân quyền `CASHIER`, `KITCHEN`, `ADMIN` |
| Frontend | `frontend/src/features/`, `frontend/src/navigation/` | Màn hình theo vai trò, POS, KDS, quản trị và báo cáo |
| Frontend API | `frontend/src/api/` | Gọi REST, contract và xử lý lỗi phía client |
| Realtime | `backend/src/config/socket.ts`, `backend/src/lib/socket.ts` | Đồng bộ trạng thái đơn và kho qua Socket.IO |
| Persistence | `backend/prisma/schema.prisma`, `backend/prisma/migrations/` | MySQL schema và lịch sử thay đổi |

Luồng bán hàng chính đi qua `orders`, `tables`, `menu`, `inventory`; trạng thái bếp cập nhật qua Socket.IO. Báo cáo nằm trong `backend/src/modules/reports/` và `frontend/src/features/reports/`. Sổ quỹ và trả hàng có module riêng, không nên suy ra doanh thu chỉ từ `Order.totalAmount`.

## Dữ liệu và môi trường

- `.env.example` liệt kê biến cần thiết; `.env` là dữ liệu máy cá nhân và bị Git bỏ qua.
- `DATABASE_URL` dành cho dev; `TEST_DATABASE_URL` phải là database test riêng. Test backend có guard tại `backend/scripts/test-database-guard.ts` vì một số test dọn bảng.
- Dữ liệu dự báo mô phỏng nằm trong `crispy_bite_forecast_demo`, sinh bởi `backend/src/scripts/seed-forecast-demo.ts`; mã đơn `SYN-` phân biệt với bán hàng thật. Code dự báo hiện ở `backend/src/modules/forecasting/`, chưa có API/UI hay mô hình ML được chọn cho vận hành.
- Ngày nghiệp vụ báo cáo dùng `Asia/Ho_Chi_Minh` tại `backend/src/modules/reports/end-of-day/end-of-day.time.ts`.

## Kiểm chứng

`backend/test/` chứa API/integration tests, các file `*.spec.ts` cạnh module kiểm logic thuần; frontend có `*.test.ts(x)`; `e2e/` chứa Playwright cho luồng web. `.github/workflows/ci.yml` cấu hình typecheck, lint, test hai workspaces và E2E với MySQL test riêng. Trước khi chạy Playwright E2E, cần build backend và frontend web, migrate/seed database `_test`, rồi kiểm tra server tại `/health`.
