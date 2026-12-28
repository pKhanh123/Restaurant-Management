# Nhiệm vụ và bằng chứng

Cập nhật bảng này khi bắt đầu/kết thúc việc nhiều bước. Chi tiết thí nghiệm dự báo nằm trong [plan riêng](.planning/2026-12-07-restaurant-demand-forecast/task_plan.md); không chép toàn bộ plan vào đây. `pending` không có nghĩa là đã kiểm thử.

| Nhiệm vụ | Trạng thái | Bằng chứng / bước tiếp theo |
|---|---|---|
| Rà soát nghiệp vụ hủy đơn | complete (local, phân tích) | Hệ thống đã có hủy cả đơn chưa thanh toán cho Admin, hủy bớt món POS đủ điều kiện cho Thu ngân/Admin, hủy tự động đơn chờ chưa thanh toán và luồng trả hàng riêng. Còn thiếu nút hủy cho đơn giao hàng trong chi tiết Hóa đơn và luồng hoàn cho đơn đã thu tiền nhưng chưa hoàn tất. Hủy sau khi bếp bắt đầu cần quy tắc xác nhận tình trạng món trước khi hoàn kho, ghi hao hụt hoặc đối soát. Đã kiểm tra 50/50 ca backend trên MySQL test riêng, 9/9 frontend và typecheck hai workspace. Chỉ cập nhật kết quả rà soát, chưa thay đổi nghiệp vụ. |
| Ca thu ngân và chọn ngày đối soát | complete (local) | Thu ngân có mục mở, theo dõi và chốt phiên két theo quyền hiện có, cùng lối tắt Bán hàng và Đặt bàn. Lịch dùng ngày Việt Nam, hiển thị `DD/MM/YYYY` và gửi `YYYY-MM-DD`. Playwright 18/18 ca Sổ quỹ, lịch Báo cáo và luồng Thu ngân–Bếp trên desktop/mobile. Vitest backend 1.337/1.337 trên MySQL 8.4 test riêng với 41 migration, frontend 442/442. Typecheck hai workspace, build backend/web và lint 0 lỗi. Xem [kế hoạch đối soát](.planning/2026-12-24-cashbook-reconciliation/TASK_PLAN.md). Chưa xác minh CI GitHub hoặc ứng dụng native. |
| Khắc phục bốn phát hiện Codex Security | complete (local) | Giới hạn `order:new` cho nhân viên, kiểm tra đích seed trước khi ghi, vô hiệu hóa công thức trong tên khách xuất CSV và chỉ bật khám phá mạng khi thiết lập cục bộ. Vitest backend đạt 1.337/1.337 ca trong 170 tệp trên MySQL 8.4 test riêng với 41 migration. Vitest frontend liên quan đạt 5/5. Playwright đạt 6/6 ca POS, KDS, QR và đồng bộ bàn–bếp trên desktop/mobile sau khi chạy lại với đúng schema fixture. Typecheck hai workspace, build backend/web, lint backend 0 lỗi và `git diff --check` đạt. Chưa triển khai hoặc kiểm chứng CI trên GitHub. |
| Quy trình chất lượng AI agent | pr_open | [PR #1](https://github.com/pKhanh123/Restaurant-Management/pull/1) chứa quy trình. VS Code đã mở `/workspace` với trạng thái **Dev Container: Crispy Bite**; Node 24.19.0, MySQL 8.4 healthy, 36 migration trên dev/test, Chromium headless smoke và typecheck đều đạt. Lần tạo đầu bị npm registry `EIDLETIMEOUT`; sau khi thêm volume cache npm/Chromium, rebuild chạy toàn bộ `postCreateCommand` tự động với mã 0. |
| CI typecheck/test/E2E | verified | [PR CI `48215532762`](https://github.com/pKhanh123/Restaurant-Management/actions/runs/48215532762) trên `db2b77b` đạt cả hai job; PR #1 `clean`, base `pKhanh`, chưa merge. Dev Container đạt typecheck backend, 136/136 file và 1.138/1.138 test trên database test riêng; lint 0 lỗi. [Ruleset `pKhanh`](https://github.com/pKhanh123/Restaurant-Management/rules/28918956) yêu cầu PR và hai check. |
| Dự báo 7 ngày và gợi ý nhập | in_progress | Dev Container đã tạo DB `crispy_bite_forecast_demo` riêng: 3.344 đơn `SYN-` hoàn tất, 21 hủy, 14 trả, 224 ngày/7 món. Script một lệnh chạy ML WAPE test 0,424502 so với baseline 4 tuần 0,439264, xuất 49 dự báo và 7 gợi ý nguyên liệu mô phỏng; chạy lại không nhân đôi đơn. `crispy_bite_dev` có 0 đơn tại thời điểm kiểm kê dự báo. Ngày 23/12, lần rà soát local trên snapshot cũ ghi nhận DB dev được tạo lại và seed 25 đơn mẫu; xem nhật ký local bên dưới. Mendeley ngoài repo là đánh giá phương pháp riêng. Đã có API/UI demo chỉ đọc; chưa đánh giá bằng doanh số thật. |
| Trích xuất bán ròng cho dự báo | in_progress | Giới hạn truy vấn theo ngày Việt Nam, món và mốc tính; 14/14 unit test dự báo đạt. MySQL test riêng đã đối chiếu ranh giới ngày, đơn hủy và thời điểm trả; vẫn cần chốt nghiệp vụ hủy món một phần. Xem plan dự báo. |
| Rà soát dự báo và bản xem trước mua hàng (phiên hiện tại) | complete (local, phạm vi code hiện có) | Sửa màn dự báo hiển thị ô hợp lệ khi kỳ thiếu dữ liệu, thêm mã mô hình/thời điểm tính cho demo; chặn vị thế tồn trùng và lượng nhận vượt lượng đặt. Backend forecast 57/57, frontend màn báo cáo 8/8, typecheck hai phía và lint file đổi đạt. Chưa có `TEST_DATABASE_URL` hoặc dữ liệu vận hành thật nên chưa chạy suite MySQL/Playwright hay đánh giá ML thực; API mua hàng vẫn bị chặn khi thiếu đơn mua xác nhận, ETA và lead time. |
| Rà soát Playwright giao diện và logic hệ thống | complete (local) | Trên MySQL 8.4 test riêng: Playwright standard 122 đạt/4 skip, extended 12/12, khóa tài khoản 4/4, quét tab 18/18 và tên tác nhân dài 4/4. Tìm và sửa lỗi tên “Người thực hiện” tràn thẻ Nhật ký ở mobile; ảnh/trace trước và ảnh sau lưu trong `.local-tools/e2e-audit-evidence/`. Frontend 442/442 test, backend 1.321/1.321 test trong 169 file, typecheck hai phía, web build và lint frontend 0 lỗi (13 cảnh báo ở file khác) đạt. Chưa kiểm chứng CI từ xa hoặc dữ liệu vận hành thật. Báo cáo: [.planning/2026-12-25-playwright-ui-logic-audit.md](.planning/2026-12-25-playwright-ui-logic-audit.md). |
| Dự báo 7 ngày chỉ đọc cho Admin | complete | Demo 7 món × 7 ngày, cùng thứ tuần trước; Playwright desktop/mobile 2/2 trên MySQL mô phỏng với quyền SELECT. POS/KDS bị từ chối; tồn kho và phiếu nhập không đổi. |
| Chặn dữ liệu hủy một phần chưa đối soát | complete | Forecast không đoán từ quantity khi có ITEM_CANCEL; 23/23 test gồm một ca MySQL báo cáo thật trên fixture. Chưa có thao tác hủy một phần trên POS. |
| Tách tiến độ phục vụ khỏi thanh toán | complete (local) | Thu ngân/POS, QR, KDS, bàn và báo cáo cuối ngày dùng đúng tiêu chí; 2/2 Playwright, 343/343 frontend, 18/18 hồi quy backend cuối. Chưa tích hợp với nhánh hủy một phần món hoặc khóa tài khoản. Xem [.planning](.planning/2026-12-15-order-workflow-fsm.md). |
| POS voucher và tổng xác nhận đơn (ghi chú kiểm thử 23/12) | in_progress (fix local) | Retest 08:58–09:00 UTC không tái hiện lỗi cũ: 77.000 → 74.844, tăng/giảm số lượng và thêm Pepsi đều ra tổng đúng; hộp xác nhận 74.844. Chưa xác minh bản ứng dụng đang mở: HEAD local `c0928ea` (15/12), build `frontend/dist` từ 03/12. Trình duyệt trong phiên này mở được trang đăng nhập 8081, cấu hình máy chủ 4000, nhưng tài khoản demo Thu ngân yêu cầu mật khẩu riêng; không vào POS để xác định bundle hay chạy lại. Code POS local đã kiểm tra lại voucher theo tổng tiền món và dùng tổng sau mã ở hộp xác nhận. HTML in có dòng giảm giá; chưa xem PDF kết xuất, chưa Playwright trên DB E2E riêng. Không khẳng định nguyên nhân khác biệt giữa hai lần thử. |
| Phản hồi form Sổ quỹ và hủy đơn thử | in_progress (fix local) | Mục tiêu: bấm Ghi sổ với 0 đ/thiếu danh mục phải báo lý do, không tạo phiếu; lỗi API hiện trong form. Đã thêm kiểm tra số tiền nguyên dương tối đa 2 tỷ, tài khoản, danh mục và thời điểm; hiển thị thông báo ngay trong form. Admin có nút hủy đơn chưa thanh toán trong chi tiết Hóa đơn, bắt buộc lý do; Thu ngân không thấy nút, luồng không thu tiền. Frontend/backend typecheck đạt, 400/400 test frontend và lint file đổi 0 lỗi; chưa có TEST_DATABASE_URL để chạy suite MySQL, chưa chạy Playwright. Đơn CRISPY-20261223-8680 vẫn chưa hủy vì chưa có phiên Admin đăng nhập trong trình duyệt kiểm thử; cần Admin thực hiện và đối chiếu trạng thái. |
| Khôi phục logo trong giao diện vận hành | in_progress (local) | Logo gốc trong `frontend/assets/brand/` còn nguyên và hiển thị trực tiếp trên trang đăng nhập. Thanh chung của Thu ngân/Bếp đã thay logo bằng chữ; đưa `BrandMark` trở lại trên thanh này, dạng ngang trên màn rộng và icon trên mobile. Frontend typecheck, lint file đổi, 5/5 test logo/điều hướng và `git diff --check` đạt. Chưa chụp được màn Thu ngân/Bếp vì phiên trình duyệt kiểm thử chưa đăng nhập; cần kiểm tra trực quan sau khi ứng dụng nạp mã mới. |
| Định lượng và hao hụt nguyên liệu | in_progress (local; chờ E2E) | Đã thêm tỷ lệ thu hồi 100% mặc định vào BOM, phép quy đổi dùng chung cho xuất kho, giá vốn, hao hụt món và gợi ý nhập; phiếu xuất hủy có mã nguyên nhân, lọc và xuất file; audit lưu BOM trước/sau. Hướng dẫn vận hành tại [.planning/2026-12-23-inventory-yield.md](.planning/2026-12-23-inventory-yield.md). Ngày 23/12, đã xác minh `crispy_bite_test` tách biệt database dev và áp migration `recipe_yield_percent` lên database test; backend/frontend typecheck, build web, lint (0 lỗi), frontend 400/400 đạt. Suite backend lần đầu 1.230/1.235 đạt; 5 ca lỗi do mock đơn hàng thiếu `menuItemIngredient.findMany`, đã cập nhật mock và chạy lại 20/20 ca trong 3 file đạt. Các integration kho/hao hụt/giá vốn đạt. Playwright đăng nhập Admin được nhưng API danh sách kho, BOM và bảng giá trả 500 trên server E2E; ảnh/trace ở `test-results/` local, cần chẩn đoán trước khi xác nhận giao diện. Chưa chạy lại toàn bộ suite backend sau sửa mock và chưa có CI mới trên GitHub. |



## Ghi chú local từ bản snapshot trước khi chuyển nhánh

Các kết quả dưới đây mô tả lần rà soát trên snapshot cũ, không phải trạng thái kiểm thử của bản portable.

| Nhiệm vụ | Trạng thái | Bằng chứng / bước tiếp theo |
|---|---|---|
| Rà soát chức năng và mục quản lý còn thiếu | complete | Đã tạo `.planning/2026-12-15-feature-gap-review/BAO_CAO_RA_SOAT_CHUC_NANG.md`, đối chiếu chat hiện thấy với `ARCHITECTURE.md`, kế hoạch dự báo, điều hướng, API và Prisma schema; nêu 5 nhóm thiếu/chưa hoàn chỉnh kèm bằng chứng và hướng khắc phục. Đây là rà soát tĩnh, không chạy test ứng dụng. |
| Khởi chạy ứng dụng và rà soát lỗi logic | complete | MySQL dev cục bộ 3307 đã có database `crispy_bite_dev` mới, tài khoản chỉ có quyền trên DB này, 36 migration và seed mẫu hoàn tất. Backend 4000/frontend 8081 trả 200; đăng nhập API và 6 API đọc trả 200. Typecheck hai workspace, 338/338 test frontend và 72/72 test backend thuần đạt. Báo cáo `.planning/2026-12-23-logic-audit/BAO_CAO_RA_SOAT_LOI_LOGIC.md` ghi 5 lỗi logic cùng bằng chứng/hướng sửa. Chưa chạy suite backend có dọn bảng hoặc Playwright vì chưa có database `_test` hoạt động; chưa sửa nghiệp vụ trước khi chốt quy tắc hoàn tiền và có môi trường kiểm thử riêng. |

## Quy trình cho nhiệm vụ mới

1. Ghi mục tiêu, đầu ra và tiêu chí nghiệm thu dưới một dòng mới; chỉ định người hoặc agent phụ trách khi có nhiều người.
2. Gắn link issue/plan nếu công việc kéo dài. Dùng worktree riêng khi làm song song.
3. Khi hoàn thành, ghi bằng chứng test, diff/PR, rủi ro còn lại; chỉ chuyển `complete` khi các tiêu chí đã được kiểm chứng.

## Việc tiếp theo

- Dev Container đã rebuild với cache npm/Chromium và chạy đủ `postCreateCommand`; cần mạng ổn định cho lần tải đầu trên máy mới. PR CI đã xanh trên `db2b77b`; chờ review và merge theo quy trình.
- README đã có lệnh tái lập baseline Mendeley và demo Docker đơn `SYN-` → ML → gợi ý nhập. Chuẩn bị API/UI và kịch bản demo có ảnh/video sau khi đặc tả dữ liệu vận hành.
- Tiếp tục các phase trong plan dự báo; không coi kết quả synthetic là hiệu năng thực tế.

## Việc cần chỉnh trong luồng hủy đơn

1. **Đơn đã thu tiền, chưa phục vụ xong.** Thêm luồng để Quản trị viên duyệt dừng phục vụ và xử lý hoàn tiền. Đối chiếu từng khoản đã nhận, cọc đã áp dụng và số đã hoàn. Ghi nhận thực chi một lần, liên kết chứng từ Sổ quỹ với giao dịch gốc và chặn chốt lại khi gửi lại yêu cầu. Khoản chuyển khoản còn chờ xác nhận phải được đối soát trước.
2. **Hủy khi bếp đã bắt đầu hoặc món đã sẵn sàng.** Cho Quản trị viên xác nhận cách xử lý theo từng dòng món. Giải phóng lượng chỉ được giữ và hoàn kho phần đủ điều kiện bán lại. Ghi hao hụt cho phần phải bỏ, giữ trạng thái cần đối soát khi chưa đủ bằng chứng. Kiểm tra tồn kho và nhật ký sau cả hai tình huống `PREPARING` và `READY`.
3. **Đơn giao hàng chưa thanh toán.** Hiển thị nút Hủy đơn trong chi tiết Hóa đơn cho Quản trị viên khi đơn đủ điều kiện của API. Kiểm thử lý do bắt buộc, cập nhật trạng thái và từ chối ở cả giao diện lẫn API khi đơn đã thu tiền, đang chờ xác nhận hoặc đã hoàn tất.
4. **Hủy tự động quá hạn.** Xác định mốc hết hạn theo loại đơn và trạng thái phục vụ, đặc biệt với đơn đã được duyệt thanh toán sau. Kiểm thử để không hủy nhầm đơn còn hiệu lực và giới hạn giá trị thời gian trên API quét thủ công.

## POS hủy một phần món, 15/12/2026
- Thu ngân/Admin hủy bớt nhưng để lại ít nhất một phần trên dòng của đơn POS thường, PENDING + UNPAID, trước khi bếp bắt đầu, chỉ khi xác minh chưa giữ tồn kho; đơn có khoản thanh toán, tồn hoặc giá điều chỉnh chưa hỗ trợ.
- Số lượng còn bán, tiền dòng/đơn và bản ghi audit ITEM_CANCEL_V1 cùng giao dịch; retry cùng yêu cầu không trừ lần hai. KDS nhận ticket mới qua room nhân viên và báo cáo Hủy món đọc đúng lượng hủy. Forecast dùng số lượng còn lại cho V1 đã xác minh, không trừ lại audit; log cũ chưa đối soát vẫn bị chặn.
- Backend 33/33, frontend 5/5, build/typecheck web đạt. Playwright desktop/mobile 2/2 trên DB E2E riêng: POS hủy 2/5, KDS cập nhật 3, báo cáo ghi 2, không tạo chuyển động tồn kho; khách QR không nhận sự kiện riêng của nhân viên.
- Chỉ local. Không push, merge hoặc triển khai.

## Khóa tài khoản nhân viên (đợt 1)

- API: Admin gọi `PATCH /api/auth/accounts/:id/lock` với `{"locked":true}` hoặc `{"locked":false}`. Tạo tài khoản, đổi vai trò, đặt lại mật khẩu và giao diện quản trị chưa thuộc đợt này.
- Không khóa tài khoản Admin ở đợt này. Ghi `USER_LOCKED` / `USER_UNLOCKED` cùng giao dịch với cập nhật tài khoản. Mở khóa không khôi phục phiên cũ.
- Thứ tự phát hành: áp dụng migration thêm cột trước khi chạy backend mới. Backend cũ không thực thi trạng thái khóa, nên không bật chức năng cho đến khi tất cả instance chạy bản mới. Thu hồi kết nối Socket.IO hiện dùng adapter đang cấu hình; môi trường nhiều instance cần adapter dùng chung và kiểm chứng trước khi phát hành.
- Chỉ chạy kiểm thử trên database test biệt lập. Không push, merge hoặc triển khai trong worktree này.

- Kiem chung cuc bo: 37 migration tren crispy_bite_dot_account_test; backend typecheck va lint file thay doi dat; 15/15 test auth/Socket.IO; 19/19 test lifecycle/payment voi fixture Prisma. Kiem thu hoi quy toan backend dang chay.

- Cập nhật sau chỉnh Socket.IO: 11/11 test khóa tài khoản và POS/KDS, typecheck backend và lint file đổi đều đạt. Dòng tiền đạt 31/31 sau khi giữ fixture MAIN trên Windows MySQL. Hồi quy backend đầy đủ đang chạy. Chưa kiểm thử Playwright.
- Kết quả hồi quy ngày 15/12: lượt đầy đủ 140 file đạt 1.145/1.148, ba sai lệch đều nằm ở kỳ vọng tên tác nhân audit cũ. Đã sửa fixture để so với tên Admin thực trong DB kiểm thử; chạy lại suite audit đạt 12/12 (exit 0). Không còn ca lỗi chưa giải quyết qua hai lượt, nhưng chưa chạy lại toàn bộ trên cùng bản cuối và chưa chạy Playwright.
### Giao diện khóa/mở và kiểm thử Playwright (15/12/2026)
- Trong hồ sơ nhân viên đã liên kết tài khoản, Admin có thể khóa/mở với xác nhận và xem trạng thái; hồ sơ chưa liên kết và tài khoản Admin không có nút này. Bản nháp hồ sơ không bị mất khi thao tác.
- Backend/frontend typecheck đạt; 19/19 test frontend liên quan đạt; lint file đổi 0 lỗi, 1 cảnh báo cũ.
- Playwright Chrome trên MySQL E2E riêng đã migrate 37 bước và seed dữ liệu mẫu: 4/4 đạt (thu ngân và bếp × desktop và mobile). Phiên bị khóa trở về đăng nhập và token cũ vẫn bị từ chối sau khi mở; tài khoản vai trò còn lại tiếp tục hoạt động và tài khoản được mở có thể đăng nhập mới.
- Giữ local; chưa push, merge, chạy CI từ xa hoặc triển khai. Chưa thực hiện E2E trên ứng dụng native hay triển khai nhiều instance.

## Báo cáo, Nhật ký và catalog mẫu (15/12/2026)
- Hoàn tất local: 5 mẫu XLSX có nhãn tiếng Việt, sheet chi tiết/tổng, giữ bộ lọc và đúng giờ Việt Nam; Nhật ký chuẩn hóa tác nhân, thời điểm, đối tượng, lý do và lọc nghiệp vụ.
- Đã đối soát đơn mẫu 3 phần phục vụ, 2 phần hủy và 64.800 đồng thu trong file. Playwright 2/2, backend mục tiêu 85/85. Preview riêng còn 0 tên E2E/FSM; không đụng dữ liệu cũ. Không push, merge hoặc triển khai.
