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
- Dữ liệu dự báo mô phỏng nằm trong `crispy_bite_forecast_demo`, sinh bởi `backend/src/scripts/seed-forecast-demo.ts`; mã đơn `SYN-` phân biệt với bán hàng thật. API/UI demo đã có tại `/api/forecasting/weekly` và màn Dự báo. Kế hoạch mua vận hành đọc bán ròng cùng BOM/tồn thật trong một snapshot; lịch, phạm vi món, hàng đang về và lead time được Admin xác nhận tại `/api/forecasting/planning-sources`. Dùng baseline trung bình cùng thứ 4 tuần, không tự bật ML. Nguồn cần xác nhận lại mỗi ngày hoặc sau nhập hàng; thiếu/không khớp dữ liệu thì chặn, không thay bằng synthetic.
- Ngày nghiệp vụ báo cáo dùng `Asia/Ho_Chi_Minh` tại `backend/src/modules/reports/end-of-day/end-of-day.time.ts`.

## Ranh giới nghiệp vụ đã thống nhất

- Gọi thêm tại bàn tạo `Order` mới, liên kết `parentOrderId` và `tableSessionId`; chỉ Thu ngân/Admin, đơn gốc đã đủ điều kiện vào bếp và còn thuộc lượt đang phục vụ. Đơn bổ sung chưa thanh toán, được gửi bếp riêng; không sửa món hoặc chứng từ đơn cũ. `DiningTable.currentSessionId` giữ cả hóa đơn đã thu trong lượt hiện tại và bị xóa khi trả bàn. Tổng bàn đọc snapshot, lấy tiền thu/cọc đã áp/hoàn từ chứng từ; cọc chưa áp hiển thị riêng như dự kiến. Chuyển cả bàn mang theo toàn bộ lượt, không tách đơn đã liên kết. Migration `20261230120000_linked_table_addons` cần chạy trước backend mới; chỉ nối đơn lịch sử còn hoạt động, không đoán lượt của hóa đơn đã hoàn tất và đã thu trước triển khai.

- Kho nguyên liệu xuất đúng một lần tại lần thu trước hoặc trước khi chuyển đơn sang `PREPARING`. `Order.ingredientsDeductedAt` bảo vệ lần thu sau; chứng từ xuất mới có `orderItemId` để không dùng BOM hiện tại đoán lại lịch sử.
- Hủy đơn chưa thanh toán qua `void`; đơn đã thu tiền nhưng chưa phục vụ xong dùng phiếu trả với `cancelUnserved`, chỉ Admin, hoàn toàn bộ cả phí giao và có chứng từ thu/chi đối ứng. Giữ khoản thu gốc và `PAID` để đối soát; tiến độ phục vụ chuyển `CANCELLED`. Không giả chuyển sang đã phục vụ.
- Món đang làm/sẵn sàng cần quyết định nhập lại hoặc hao hụt theo dòng. Hao hụt liên kết lượng đã xuất, không trừ kho lần hai; nhập lại đảo từ lượng/cost đã xuất, không lấy công thức hôm nay. Lịch sử không đủ nguồn cho xử lý hỗn hợp bị chặn để đối soát.
- Tự hết hạn chỉ áp dụng đơn chờ trả trước tại bàn/mang đi; không áp dụng cho đơn giao hoặc được duyệt trả sau. Thời gian quét phải là số nguyên 1–1440 phút.
- Admin có màn Tài khoản đăng nhập trong Nhân viên để cấp tài khoản, đổi vai trò/đặt lại mật khẩu. Mọi nhân viên có Đổi mật khẩu trên thanh chung. Đổi quyền/mật khẩu tăng phiên bản phiên và thu hồi Socket.IO sau commit. Không tự hạ quyền chính mình hoặc mất quản trị viên cuối.
- Đăng nhập lấy IP từ Express/socket; mặc định Express không tin header chuyển tiếp do client tự gửi. Nếu triển khai sau proxy, phải thiết lập phạm vi proxy tin cậy theo hạ tầng; không bật tin mọi proxy.
- Xuất XLSX/CSV dùng helper `downloadFile`; native lưu vào cache, chia sẻ qua Expo và dọn cache. Bản in báo cáo native dùng Expo Print/Sharing, giữ phạm vi trang và summary của snapshot. Viewport mobile web và thiết bị native được nghiệm thu riêng.

Chính sách VAT của nhánh portable vẫn là giá trước VAT + 8%; việc này không tự chuyển dữ liệu từ nhánh dùng giá đã gồm VAT.

## Kiểm chứng

`backend/test/` chứa API/integration tests, các file `*.spec.ts` cạnh module kiểm logic thuần; frontend có `*.test.ts(x)`; `e2e/` chứa Playwright cho luồng web. `.github/workflows/ci.yml` cấu hình typecheck, lint, test hai workspaces và E2E với MySQL test riêng. Trước khi chạy Playwright E2E, cần build backend và frontend web, migrate/seed database `_test`, rồi kiểm tra server tại `/health`.
