# Rà soát chức năng và mục quản lý còn thiếu

Ngày rà soát: 15/12/2026. Phạm vi: đoạn chat hiện thấy và mã nguồn/tài liệu trong repository; chưa chạy ứng dụng hoặc kiểm thử lại nghiệp vụ.

## Tóm tắt đoạn chat và hiện trạng

Người dùng yêu cầu đọc hiểu cuộc trao đổi, tìm các chức năng hoặc mục quản lý còn thiếu và lập báo cáo ngắn để khắc phục. Hướng dẫn repository yêu cầu giữ nguyên công việc có sẵn, đối chiếu code/schema/test và ghi nhận giới hạn kiểm chứng. Đoạn chat hiện thấy không chứa đặc tả chức năng nào khác.

Hệ thống đã có POS, bếp, bàn, đơn hàng/trả hàng, kho/NCC/phiếu nhập, khách hàng, đặt bàn, nhân sự, sổ quỹ và báo cáo bán hàng/cuối ngày qua các tab theo vai trò trong `frontend/src/navigation/RoleTabs.tsx`. Vì vậy, các mục dưới đây là **phần còn thiếu hoặc chưa hoàn chỉnh**, không phải danh sách toàn bộ phân hệ cần xây mới. Tuyên bố “100% hoàn thành” trong `PROJECT_PROGRESS.md` chỉ phản ánh các phase cũ, không bao phủ các khoảng trống đã thấy.

## Danh sách cần khắc phục

| Ưu tiên | Mục | Bằng chứng hiện tại | Việc cần làm / tiêu chí hoàn thành |
|---|---|---|---|
| P1 | Quản lý tài khoản đăng nhập | `backend/src/modules/auth/auth.routes.ts` chỉ có đăng nhập và `me`; `backend/prisma/seed.ts` tạo tài khoản mẫu; màn hình nhân viên chỉ liên kết tài khoản có sẵn. | Thêm quản trị tài khoản theo quyền Admin: tạo, đổi vai trò, đặt lại mật khẩu, khóa/mở tài khoản; liên kết an toàn với nhân viên và kiểm thử phân quyền, phiên đăng nhập sau khi khóa. |
| P1 | Dự báo 7 ngày và gợi ý nhập trong ứng dụng | `TASKS.md` và `.planning/2026-12-07-restaurant-demand-forecast/task_plan.md` còn `in_progress`/`pending`; `backend/src/app.ts` không gắn route dự báo, `RoleTabs.tsx` không có mục dự báo. Demo hiện dùng đơn `SYN-` mô phỏng. | Hoàn thành trích xuất bán ròng và quy tắc ngày bán; thêm API Admin và màn hình dự báo đọc đơn/nguồn mô hình/độ bất định/gợi ý; kiểm thử dữ liệu rỗng, phân quyền và không tự ghi kho. Chỉ đánh giá hiệu năng trên doanh số thật khi có nguồn hợp lệ. |
| P1 | Dữ liệu kế hoạch nhập hàng | `backend/prisma/schema.prisma` có `Supplier` và `PurchaseReceipt` nhưng không có lead time hay đơn đặt hàng đang về; `.planning/.../findings.md` nêu rõ giới hạn này. | Đặc tả và lưu thời gian giao hàng, đơn đặt NCC và lượng hàng đang về; dùng chúng khi tính nhu cầu trong thời gian chờ, tránh gợi ý nhập trùng. Giữ bước quản lý duyệt trước khi tạo chứng từ. |
| P2 | Báo cáo theo chủ đề | `frontend/src/features/reports/ReportsWorkspaceScreen.tsx` khóa 6 tab: Hàng hóa, Khách hàng, Nhà cung cấp, Nhân viên, Kênh bán hàng, Tài chính. `backend/src/modules/reports/reports.routes.ts` mới có báo cáo ngày/cuối ngày. | Chốt chỉ số, bộ lọc và quyền xem cho từng tab; triển khai API/UI theo thứ tự nhu cầu; đối soát với giao dịch kho, trả hàng và sổ quỹ trước khi mở tab. |
| P3 | Tùy chọn nhân sự ngoài MVP | `backend/src/modules/employee-settings/employee-settings.query.service.ts` trả nhiều capability `false`; giao diện thiết lập chấm công và lương hiển thị “Chưa hỗ trợ trong MVP”. | Xác định mục nào thật sự cần vận hành (chấm công di động/tự động, tạo/cập nhật bảng lương tự động, thuế, bảo hiểm), đặc tả và kiểm thử từng mục trước khi bật; nếu chưa nằm trong phạm vi, ghi rõ trong tài liệu sản phẩm. |

**Thứ tự đề xuất:** chốt quản trị tài khoản và nguồn dữ liệu bán thật; hoàn thiện dữ liệu đặt hàng/lead time để dự báo có đầu vào đúng; triển khai dự báo API/UI; mở báo cáo theo nhu cầu; cuối cùng chọn các mở rộng nhân sự. Đây là rà soát tĩnh, chưa xác nhận chất lượng chạy thực tế hoặc CI của các chức năng đang có.
