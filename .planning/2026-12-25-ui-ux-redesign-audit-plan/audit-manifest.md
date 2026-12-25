# Audit manifest UI/UX Crispy Bite — 25/12/2026

## Manifest triển khai B00 — Login

- Quyền: yêu cầu tiếp theo giao thực hiện các phase, commit và push. Checkpoint `afa6a2e244c871cc3a19c8f6a7e13a71cd63fd20`; worktree `.worktrees/ui-redesign-phases`; nhánh `codex/portable-ui-redesign-phases` tránh workflow đồng bộ sang repository khác.
- Allowlist mã nguồn B00: `frontend/src/features/auth/LoginScreen.tsx` duy nhất. Trong render, cho phép đổi biểu thức màu của brand panel/logo plate, heading/body/status và thêm role/name cho Pressable banner server. Trong StyleSheet, cho phép `scrollContent`, `composition`, `compositionDesktop`, `brandPanel`, `brandPanelDesktop`, `brandPlate`, `brandMessage`, `brandHeading`, `brandBody`, `shiftStatus`, `statusDot`, `shiftText`, `formPanel`, `formPanelDesktop`, `formHeader`, `title`, `description`, `serverBanner`, `serverBannerLeft`, `serverBannerText`, `serverBannerChange`, `demoSection`, `demoRow`, `demoDescription`. Nhóm layout/semantics thuộc vùng vàng. Kiểm 320–1440 px và chiều cao mobile ngắn.
- Khóa toàn bộ hooks, state, keyboard submit, handlers, API, copy nghiệp vụ, điều kiện hiển thị, route, provider, component dùng chung và test IDs. INV-01/02/03/10/11 áp dụng.
- Baseline/post: build web + typecheck/lint/Vitest, Playwright Login, test đăng nhập ba vai trò bằng tài khoản fixture đang có, keyboard và trạng thái lỗi, ảnh light/dark trước/sau. Cổng riêng cho web/API và clone MySQL test. Rollback riêng file/commit B00 sau khi kiểm Git overlap.

## Manifest triển khai B01 — Điều hướng theo vai trò

- Tại viewport rộng, tab Thu ngân đang dùng chữ 12 px và dấu gạch mảnh trên nền tối. Tăng cỡ nhãn desktop, làm rõ nền mục đang chọn và thêm đệm cho nhóm tab. Tab ngang Admin giữ bố cục và cỡ vùng bấm, dùng khoảng cách biểu tượng/nhãn nhất quán.
- Allowlist B01: `frontend/src/navigation/RoleTabs.tsx` duy nhất. Chỉ `operationBar.selected`, biểu thức style nền của tab trong `NavigationItems`, thêm `styles.commandNavLabel` trên Text cho command nav, và style keys `commandTab`, `tabItem`. Mức vàng vì B01 xuất hiện trên các role và viewport khác nhau. Khóa mapping role/tab, state, press handlers, active component, deep link, toggle và các breakpoint.
- Kiểm chứng trước/sau: `audit-navigation-health.spec.ts` và `workspace-panel.spec.ts` (24 ca trước sửa), ảnh 393/1440 px, đăng xuất bằng bàn phím và lưu theme của từng vai trò. Rollback riêng file RoleTabs sau khi xác nhận diff.

## Manifest triển khai B02.1 — POS

- Ảnh desktop cho thấy giá trên thẻ món compact khó quét. Tăng cỡ giá và thống nhất số cột tiền giỏ hàng. Các hàng tổng có thể xuống dòng khi chữ dài. Baseline 14/14 ca cho POS–KDS và form vận hành.
- Allowlist: `frontend/src/features/pos/MenuItemCard.tsx` chỉ `styles.compactPrice` áp dụng variant compact của POS. Variant ảnh màn QR không dùng key này. `frontend/src/features/pos/POSScreen.tsx` chỉ `styles.cartCount`, `styles.totalRow`, `styles.grandTotalRow`, `styles.grandTotalValue`. Vàng cho xuống dòng; các hàm tính tiền, hiển thị số, order, checkout/payment, modal binding và role khóa.
- INV-04/05/10/11: đối chiếu Playwright POS→bếp/hóa đơn và form ở 320/393 px; kiểm thẻ giá, giỏ có/rỗng và app ở 393/1440 px. Rollback chỉ các hunk B02.1 nếu gate không đạt.

## Manifest triển khai B02.2 — Bàn, hóa đơn, sổ quỹ

- Allowlist: `frontend/src/features/tables/TableScreen.tsx` style `tableLabel` và `orderTotal`. `frontend/src/features/orders/OrdersScreen.tsx` style `detailBreakdown` và đúng tham chiếu style để lấy `theme.borderSubtle`. `frontend/src/features/cashbook/CashbookScreen.tsx` style `cardLabel` và `cardAmount`. Chỉnh nhịp chữ và viền trong light/dark, giữ form, dòng dữ liệu, tiền, filter và link chứng từ. Mức xanh cho màu chữ/viền, vàng cho line-height vì có thể ảnh hưởng chiều cao thẻ.
- INV-05/07/10/11: 14 ca liên kết chứng từ và bố cục phiếu quỹ đã đạt trước patch; kiểm lại sau build, thêm form bàn màn ngắn và quan sát 393/1440 px. Đảo riêng hunks trên ba file nếu có regression.

## Manifest triển khai B03 — KDS

- Allowlist: `frontend/src/features/kds/KdsBoard.tsx`, chỉ style keys `laneTitle`, `ticket`, `ticketHeader`, `timer`, `parts`, `itemNote`. Tăng mức dễ đọc của tên nhóm, thời gian và ghi chú. Vàng cho khoảng cách trên ticket, kiểm độ dài tên món và action trên mobile.
- INV-04/05/10/11: baseline POS→KDS 2 project và form KDS liên quan đạt trước patch. Kiểm lại ticket, cập nhật trạng thái, lỗi đồng bộ REST, form hao hụt và bàn–bếp realtime. Không đổi danh sách trạng thái, callback, API, socket, bộ đếm hay nội dung vé.

## Manifest triển khai B04 — QR, đặt bàn và kiosk

- Allowlist: `frontend/src/features/customer/TableOrderScreen.tsx` styles `screenTitle`, `cartPrice`, `qrAmount`. `frontend/src/features/customer/ReservationBookingScreen.tsx` styles `formTitle`, `depositAmount`. `frontend/src/features/attendance-kiosk/EmployeeAttendanceKioskScreen.tsx` styles `card`, `title`, `subtitle`. Font, nhịp và cỡ chữ rõ hơn ở menu, số tiền và trang chấm công. Không đổi QR token, ảnh QR, thanh toán, logic reservation, hoặc định danh thiết bị.
- INV-01/06/09/10/11: baseline 18 ca form khách/kiosk và 2 ca giao dịch QR đạt sau khi dùng schema đúng theo guard. Playwright trước/sau, kiosk Vitest, ảnh public 320/393/1440 px. Thay đổi giới hạn trong ba nhóm styles.

## Manifest triển khai B05–B09 — Quản trị

Các nhóm có file riêng. Baseline Admin 30 ca bao gồm lịch báo cáo, truy nguyên chứng từ, form Admin, kho/nhà cung cấp, khách hàng, phân trang nhân sự và màn ngắn. Trước/sau đối chiếu các tab Admin ở 393/1440 px và chạy lại các ca phù hợp. INV-07/08/09/10/11 áp dụng. Mỗi nhóm có thể rollback riêng trước khi bàn giao.

| Batch | File và block được sửa | Phạm vi kiểm lại |
|---|---|---|
| B05 | `frontend/src/features/reports/ReportsWorkspaceScreen.tsx` styles `tabs`, `tablist`, `tab`. `frontend/src/features/reports/EndOfDayReportView.tsx` styles `title`, `subtitle`, `columnTitle`, `number`. | Điều hướng báo cáo, ngữ nghĩa bảng, lọc ngày, drilldown và tài liệu, PDF/XLSX qua test hiện có. Giữ nền giấy sáng của cả báo cáo lẫn modal truy nguyên. |
| B06 | `frontend/src/features/admin/MenuManagementScreen.tsx` banner tĩnh: bỏ badge “Tính năng mới”, giữ câu hướng dẫn; bỏ style `noticeBadge`, chỉnh `noticeBar`, `noticeText`, `itemPrice`. `PriceListScreen.tsx` styles `statValue`, `moneyCol`, `marginCol`, `priceInput`. `VoucherManagementScreen.tsx` style `statValue`. | Bảng giá canh số đồng đều, tên/giá dễ quét, thao tác/form catalog còn truy cập được. Badge trang trí thuộc vùng vàng, không thay status bán hoặc ưu đãi. |
| B07 | `frontend/src/features/admin/InventoryScreen.tsx` chỉ `shellStyles.sectionNav`, `sectionButton`, `sectionButtonText`. `frontend/src/features/admin/InventoryCatalogScreen.tsx` styles `reservedItem`, `reservedLabel`, `reservedHint`. | Cuộn rail, vùng chạm, filter, các luồng vào form kho và nhà cung cấp. Không đổi chọn section, điều kiện nguyên liệu hoặc quyền thao tác. |
| B08 | `frontend/src/features/admin/CustomerManagementScreen.tsx` styles `amount`, `netSales`. `ReservationManagementScreen.tsx` styles `amount`, `rowTitle`. `AuditLogScreen.tsx` styles `actorName`, `timestampText`. | Dữ liệu tiền giữ định dạng, lịch sử khách vẫn truy nguyên được, bản ghi nhật ký tên dài không tràn. |
| B09 | `frontend/src/features/admin/EmployeeWorkspaceScreen.tsx` styles `subnav`, `tab`, `tabText`. `EmployeeManagementScreen.tsx` styles `amount`, `subline`. | Tab và phân trang màn ngắn, giao diện hồ sơ và theme. Giữ điều kiện quyền, dữ liệu định danh và hành vi quản trị tài khoản. |

## 1. Quyền tại thời điểm audit và checkpoint

**Mode: AUDIT-ONLY. Allowlist mã nguồn/config/test/runtime: rỗng.** Chỉ các tài liệu `.planning/2026-12-25-ui-ux-redesign-audit-plan/{task_plan.md,findings.md,progress.md,audit-manifest.md}`, hai ảnh baseline login và **dòng mới riêng** trong `TASKS.md` thuộc patch phiên này. `.planning/.active_plan` do initializer skill tạo. Danh sách ứng viên bên dưới **không cấp quyền triển khai**; phải lập manifest mới theo đúng scope PILOT/IMPLEMENT trước mỗi batch.

- Base Git: `afa6a2e244c871cc3a19c8f6a7e13a71cd63fd20`, branch `codex/portable-operational-ui-20261215`; staged rỗng tại lần audit đầu.
- Dirty trước phiên: `TASKS.md` một dòng về định lượng/hao hụt đã sửa; sáu plan `.planning/` và bốn thư mục `backend/test-staff-layout-*` untracked. Giữ nguyên tất cả. `docs/` bị Git ignore.
- Không gọi kết quả Playwright ngày 25/12 ghi trong `TASKS.md` là baseline cho patch tương lai: revision và môi trường cần đo lại trước batch.
- `npm` không có trên PATH phiên PowerShell; local Node là 24.24.0 (engines yêu cầu 24.19.0). Dùng local binary cho kiểm tĩnh đã ghi ở `findings.md`; trước triển khai cần môi trường Node/npm khớp hoặc ghi rõ khác biệt.

## 2. Brand, kiến trúc và flow thực tế

Brand hiện hữu: logo Crispy Bite đỏ/cam trong `frontend/assets/brand/`; token primary `#B42318`, secondary `#C66A15`, nền trung tính ấm, font Barlow Condensed cho nhận diện/tiêu đề và Inter cho nội dung. Chọn định hướng tạm **ấm, rõ, nhanh, tin cậy** từ tài sản/code; đây là giả định thiết kế cần kiểm bằng màn hình thực, không thay token toàn cục theo palette xanh mẫu của spec. Light mặc định cho Guest/Cashier/Admin, dark mặc định cho Kitchen; preference lưu theo role.

Định hướng presentation theo tác vụ, cần xác thực qua pilot và ảnh thực:

- Login/khách: nhận diện rõ nhưng form và bước tiếp theo nổi hơn trang trí; giữ cấu hình server, demo roles và thông báo lỗi nguyên nghĩa.
- Thu ngân/POS/KDS: mật độ thao tác nhanh, số tiền/trạng thái/ticket dễ quét, vùng chạm hiện có (44px, tác vụ POS/KDS chính 52px theo README), không giấu action trên mobile.
- Admin: table/form/toolbar theo nhóm nghiệp vụ, ưu tiên scan/so sánh và error recovery; không biến bảng thành card hàng loạt.
- Toàn hệ thống: dùng token ấm hiện có, kiểm tương phản trên light/dark; chỉ giữ gradient/card/pill/motion khi hỗ trợ brand/tác vụ, không thêm KPI/review/copy/asset giả.

`RootNavigator.tsx` chọn kiosk `/kiosk-cham-cong`, booking `/dat-ban`/query, QR guest token/table, login hoặc role tabs. `RoleTabs.tsx` có Cashier 5 tab, Kitchen 1 tab, Admin 12 tab; nhiều workspace còn có subtab riêng. Ở code hiện tại Admin navigation là thanh ngang phía trên, Cashier desktop nằm trong command bar; README mô tả sidebar trái là tài liệu chưa khớp. Không sửa navigation chỉ vì lệch mô tả.

Shared UI: `frontend/src/ui/{BrandMark,AppIcon,Button,Field,Feedback,ScreenHeader,StatusBadge,Surface,WebPresentation,OrderQuantityInput,tokens}.tsx/ts` và `frontend/src/theme/{colors,typography,spacing}.ts`. Kiểm sơ bộ 70 file feature/navigation import `ui`, 79 file có nhắc các primitive; mỗi batch shared phải xác nhận consumers/variants thật, không lấy số này làm danh sách đầy đủ.

## 3. Issue log có bằng chứng

| ID | Vùng | Mức | Bằng chứng | Tác động | Đề xuất và acceptance | Trạng thái |
|---|---|---|---|---|---|---|
| AUD-01 | Login, banner Máy chủ | Trung bình, trợ năng | `LoginScreen.tsx` banner `Pressable` thiếu `accessibilityRole`; browser ở 390px cho `DIV tabindex=0 role=null` ở Tab thứ ba | Screen reader có thể không nhận đúng control; cần kiểm Enter/Space | Nếu PILOT Login được giao, thêm role theo semantics sau baseline keyboard/reader; giữ handler mở cấu hình, focus, hai control cấu hình hiện có; test trước/sau | Chưa sửa |
| AUD-02 | Điều hướng desktop | Thấp, sai lệch tài liệu | README nói sidebar từ 1200px; `RoleTabs.tsx` render thanh ngang/command bar | Dễ thiết kế theo baseline sai | Ghi code/browser hiện hành là mốc; cập nhật README chỉ nếu có task tài liệu riêng | Chưa sửa |
| AUD-03 | E2E toàn hệ thống | Gate blocker | Shell hiện không có `TEST_DATABASE_URL`, `DATABASE_URL`, `PLAYWRIGHT_BASE_URL`; 4000/8081 đang listen và README cấm dùng dev ports cho E2E | Không thể chứng minh critical flow trước/sau an toàn | Chuẩn bị test MySQL `_test` và API/web cổng riêng theo README, xác minh identity rồi mới chạy Playwright; thiếu thì NOT TESTED/CHƯA NGHIỆM THU | Chưa kiểm |

Chưa có kết luận thị giác cho POS/KDS/Admin/QR vì chưa vào bằng môi trường test cô lập. Ảnh Login light trước ở `baseline-login-390.png` và `baseline-login-1440.png`; server dev 8081 đã chạy sẵn, chưa chứng minh bundle tương ứng HEAD. Đây là quan sát sơ bộ, phải chụp lại từ build cô lập trước PILOT. Chưa có ảnh sau vì chưa đổi UI.

## 4. Invariant inventory

`Baseline` dưới đây phân biệt code/test tĩnh với flow runtime. Mọi `Post` hiện **NOT TESTED** vì chưa có source patch; trước PILOT phải đo baseline ở đúng revision và môi trường cô lập.

| ID | Vùng/role | Input/điều kiện → action → output/side effect phải giữ | Baseline hiện có | Post |
|---|---|---|---|---|
| INV-01 | Guest/Login | URL/query/hash/kiosk/booking/QR và session → chọn đúng màn, token/params nguyên vẹn | `RootNavigator.tsx` audit tĩnh; `RootNavigator.test.tsx`; browser chỉ Login | NOT TESTED |
| INV-02 | Auth/role | Credential/demo login → auth/session, role tabs, logout và permission đúng; không lộ token | `LoginScreen.tsx`, `RoleTabs.tsx`, test frontend 442/442; đăng nhập runtime NOT TESTED | NOT TESTED |
| INV-03 | Theme/brand | Role và lựa chọn thủ công → light/dark, lưu/khôi phục theo role; asset/font hiển thị | `ThemeContext.tsx`, `theme.test.ts`, `BrandMark.test.tsx`; ảnh Login light | NOT TESTED |
| INV-04 | POS/Cashier | Tìm/chọn món, modifier, quantity, voucher, loại đơn → giỏ/tổng/payload/receipt/payment như cũ, không submit lặp | `POSScreen.tsx`, `posTotals.test.ts`, `useCartVoucher.test.tsx`; E2E NOT TESTED | NOT TESTED |
| INV-05 | Table/KDS | Bàn/đơn → ticket REST/Socket, chuyển PENDING/PREPARING/READY và đồng bộ theo quyền | `TableScreen.tsx`, `KDSScreen.tsx`, `KdsBoard.test.tsx`; E2E NOT TESTED | NOT TESTED |
| INV-06 | Guest QR/booking | QR/check-in/token, cart và đặt bàn → quyền gửi món/thanh toán/trạng thái đúng, không giao dịch trên dev/production khi test | `TableOrderScreen.tsx`, `ReservationBookingScreen.tsx`, E2E spec tồn tại; runtime NOT TESTED | NOT TESTED |
| INV-07 | Orders/Cashbook | Filter/page, invoice/return/voucher, navigation chứng từ và tiền → dữ liệu/đơn vị/xuất in/side effect đúng | `OrdersScreen.tsx`, `CashbookScreen.tsx`, test frontend; runtime NOT TESTED | NOT TESTED |
| INV-08 | Admin catalog/inventory | Menu/giá/voucher, tồn/BOM/mua/trả/kiểm kê/hao hụt → field/validation/permission/API/export không đổi | Feature/test tĩnh; MySQL/Playwright NOT TESTED | NOT TESTED |
| INV-09 | Admin people/reports | Customer/reservation/employee/payroll/attendance, report/forecast/audit → filter, totals, period, permissions, export và thông tin thật | Feature/test tĩnh; report synthetic có nhãn mô phỏng; runtime NOT TESTED | NOT TESTED |
| INV-10 | Shared UI | Props/events/testID, labels, disabled/loading/error, form owner, focus, theme variants/consumer đúng | `ui.test.ts`, `BrandMark.test.tsx`, typecheck PASS; browser Login một phần | NOT TESTED |
| INV-11 | Scope/security | Không đổi `frontend/src/api`, business contexts/lib, backend/DB, auth/RBAC, route, config/dependency/lockfile, test assertions hay dữ liệu thật | Git baseline đã ghi | NOT TESTED |

## 5. Phân mức và protected blocks

| Mức | File/block ứng viên hay bị khóa | Điều kiện |
|---|---|
| Xanh | Typography, màu, border/radius, spacing **chỉ trong style key scoped đã chỉ đích** và class presentation không đổi binding; ví dụ Login `styles.brandHeading`, `brandBody`, `title`, `description`, `demoLabel`, `demoDescription` | Chỉ khi mode/scope PILOT/IMPLEMENT đã giao, ảnh/flow trước sau, contrast và diff từng hunk |
| Vàng | `StyleSheet.create` chứa geometry/visibility/overflow, JSX/DOM, responsive, modal/form/table, shared `ui/`/`theme/`, `RoleTabs.tsx` shell, `WebPresentation.tsx`; ví dụ Login `composition*`, `brandPanel*`, `formPanel*`, `serverBanner`, `demoRow` | Baseline critical + targeted test, mapping consumers, rollback và scope cụ thể; nếu thiếu thì dừng |
| Đỏ | `RootNavigator.tsx` parse/branch URL; `RoleTabs.tsx` `tabsByRole`, `selectTab`, `openCashDocument`, active/role/logout/theme handlers; Login `demoRoles`, `handleLogin`, `handleDemoLogin`, state/input binding/submit; mọi API/data/auth/security/business validation/state/effects/handlers, backend/prisma, dependency/config/CI, destructive Git/production | Không sửa trong UI-only; duyệt riêng với rủi ro/test/rollback, task nghiệp vụ riêng khi cần |

**Protected directories mặc định:** `backend/`, `frontend/src/api/`, `frontend/src/contexts/`, `frontend/src/lib/` cho logic nghiệp vụ, `backend/prisma/`, `e2e/` fixture/expected behavior, `package*.json`, lockfile, Expo/Babel/TypeScript/Playwright/ESLint config, `.github/`, `.env*`. Test trình bày chỉ thêm/cập nhật khi scope giao và assertion không yếu đi; không coi file test là quyền sửa sẵn.

### Manifest ứng viên B00 — PILOT Login, chưa được cấp quyền

```yaml
mode: PILOT # chỉ khi người dùng giao rõ
batch_id: B00
scope: 'LoginScreen, chỉ presentation và lỗi semantics banner AUD-01'
base_revision: 'đo lại trước patch; hiện afa6a2e244c871cc3a19c8f6a7e13a71cd63fd20'
allowlist_candidate:
  - path: frontend/src/features/auth/LoginScreen.tsx
    blocks_green: [styles.brandHeading, styles.brandBody, styles.title, styles.description, styles.demoLabel, styles.demoDescription]
    blocks_yellow_if_gated: [styles.composition, styles.compositionDesktop, styles.brandPanel, styles.brandPanelDesktop, styles.formPanel, styles.formPanelDesktop, styles.serverBanner, styles.demoRow, 'server banner Pressable: accessibilityRole only']
protected: [demoRoles, handleLogin, handleDemoLogin, state, Field bindings, Button props/handlers, ServerConfigModal contract, RootNavigator, ThemeContext, theme tokens]
invariants: [INV-01, INV-02, INV-03, INV-10, INV-11]
affected: [guest login mobile/desktop, light/dark, server config entry, demo roles]
pre_post: [frontend typecheck/lint/unit, loginInvalidCredentials.test.tsx, ui-consistency login cases, 320/390/768/1280/1440 keyboard/focus/contrast/zoom/states, same-state screenshots]
rollback: 'reverse only B00 hunks after dry-run and overlap check; retain prior TASKS.md edit'
```

Không thêm `ui/BrandMark`, `ui/Button`, `ui/Field`, global theme hoặc server modal vào B00 tự động. Nếu thật sự cần shared block, lập manifest bổ sung **trước sửa**, xác định consumers và test blast radius.

## 6. Inventory screen và batch ứng viên toàn hệ thống

Các dòng dưới đây là **điểm neo style để audit batch tương lai**, không phải allowlist sửa toàn `StyleSheet.create`. Chỉ chọn từng style key/property cần thiết sau khi có scope, baseline và impact. Phần function body, hook, conditional rendering, JSX binding và inline props ngoài manifest batch đều khóa. File child/modal được kiểm theo import graph trước khi thêm vào manifest.

| Batch | Exact screen file → điểm neo style hiện tại |
|---|---|
| B00 Login | `frontend/src/features/auth/LoginScreen.tsx` → `styles` dòng 231 |
| B02 Thu ngân/POS/bàn/đơn/quỹ | `frontend/src/features/pos/POSScreen.tsx` → `styles` 764; `frontend/src/features/tables/TableScreen.tsx` → `styles` 1052; `frontend/src/features/tables/TableManagementScreen.tsx` → `styles` 83; `frontend/src/features/orders/OrdersScreen.tsx` → `styles` 295; `frontend/src/features/orders/SalesReturnListScreen.tsx` → `styles` 122; `frontend/src/features/orders/DeliveryPartnersScreen.tsx` → `styles` 50; `frontend/src/features/cashbook/CashbookScreen.tsx` → `styles` 365 |
| B03 Bếp | `frontend/src/features/kds/KDSScreen.tsx` → `styles` 554 |
| B04 Khách/kiosk | `frontend/src/features/customer/TableOrderScreen.tsx` → `styles` 1159; `frontend/src/features/customer/ReservationBookingScreen.tsx` → `styles` 122; `frontend/src/features/attendance-kiosk/EmployeeAttendanceKioskScreen.tsx` → `styles` 208 |
| B05 Báo cáo | `frontend/src/features/reports/ReportsWorkspaceScreen.tsx` → `styles` 45; `frontend/src/features/reports/DashboardScreen.tsx` → `styles` 1017; `frontend/src/features/reports/EndOfDayReportScreen.tsx` → `styles` 160; `frontend/src/features/reports/ForecastScreen.tsx` → `styles` 121 |
| B06 Catalog/giá/ưu đãi | `frontend/src/features/admin/MenuManagementScreen.tsx` → `styles` 1614; `frontend/src/features/admin/PriceListScreen.tsx` → `styles` 222; `frontend/src/features/admin/VoucherManagementScreen.tsx` → `styles` 626 |
| B07 Kho/mua hàng | `frontend/src/features/admin/InventoryScreen.tsx` → `shellStyles` 1368 và `styles` 1376; `frontend/src/features/admin/InventoryCatalogScreen.tsx` → `styles` 332; `frontend/src/features/admin/InventoryCheckComposerScreen.tsx` → `styles` 57; `frontend/src/features/admin/InventoryCheckListScreen.tsx` → `styles` 121; `frontend/src/features/admin/InventoryWasteComposerScreen.tsx` → `styles` 355; `frontend/src/features/admin/InventoryWasteListScreen.tsx` → `styles` 191; `frontend/src/features/admin/PurchaseReceiptComposerScreen.tsx` → `styles` 417; `frontend/src/features/admin/PurchaseReceiptListScreen.tsx` → `styles` 290; `frontend/src/features/admin/PurchaseReturnComposerScreen.tsx` → `styles` 55; `frontend/src/features/admin/PurchaseReturnListScreen.tsx` → `styles` 62; `frontend/src/features/admin/SupplierListScreen.tsx` → `styles` 155 |
| B08 Khách/đặt bàn/nhật ký Admin | `frontend/src/features/admin/CustomerManagementScreen.tsx` → `styles` 197; `frontend/src/features/admin/ReservationManagementScreen.tsx` → `styles` 243; `frontend/src/features/admin/AuditLogScreen.tsx` → `styles` 669 |
| B09 Nhân sự Admin | `frontend/src/features/admin/EmployeeWorkspaceScreen.tsx` → `styles` 104; `frontend/src/features/admin/EmployeeManagementScreen.tsx` → `styles` 273; `frontend/src/features/admin/EmployeeScheduleScreen.tsx` → `styles` 295; `frontend/src/features/admin/EmployeeAttendanceScreen.tsx` → `styles` 324; `frontend/src/features/admin/EmployeePayrollScreen.tsx` → `styles` 272; `frontend/src/features/admin/EmployeeCommissionScreen.tsx` → `styles` 301; `frontend/src/features/admin/EmployeeSettingsScreen.tsx` → `styles` 73 |
| B10 Chưa thấy consumer active | `frontend/src/features/admin/AdminScreen.tsx` → `styles` 58. Không sửa chỉ để đồng bộ thẩm mỹ; xác minh đường vào/consumer hoặc loại khỏi scope. |

**B01 shared shell** có `frontend/src/navigation/RoleTabs.tsx` → `styles` dòng 253 và JSX command/nav; `frontend/src/ui/{Button,Field,Surface,StatusBadge,ScreenHeader,Feedback,BrandMark,AppIcon}.tsx`, `frontend/src/theme/{colors,typography,spacing}.ts`, `frontend/src/ui/tokens.ts`, `frontend/src/ui/WebPresentation.tsx` chỉ là **đối tượng audit**. Không thay global token/default/contract theo batch nếu chưa xác định đủ route/variants. `RootNavigator.tsx` logic route khóa; `ThemeContext.tsx` logic preference khóa.

**Child UI cần truy vết riêng khi mở batch:** B02 `MenuItemCard`, `MenuCategoryPills`, `ModifierModal`, `ReceiptModal`, `OrderPricingSnapshotPanel`, `CashDrawerPanel`, `CashTracePanels`; B03 `KdsBoard` (`styles` dòng 172), `OrderKitchenStockTrace`; B04 `CustomerCartModal` (`styles` dòng 431); B05 `EndOfDayReportFilters/View`, `ReportTraceModal`, `SyntheticWorkflowPanel`; B06 `MenuImportModal`, `MenuBulkActions`, `PriceListImportModal`; B07 supplier/receipt/return/check/waste composer và các modal; B08 `CustomerTimelineSheet`, bàn/đặt bàn dialogs; B09 form, payroll, attendance, schedule, lock panels/modals. Danh sách này không phải allowlist và có thể chưa đầy đủ; trước từng batch dùng import/consumer graph để chốt.

## 7. Kế hoạch rollout theo gate, chỉ chạy khi được giao mode/scope

| Batch | Mục tiêu presentation và phạm vi nhỏ | Critical checks bắt buộc bổ sung vào typecheck/lint/unit + ảnh/state |
|---|---|---|
| B00 PILOT | Login 1 màn: hierarchy/spacing/typography và AUD-01 nếu đủ gate; giữ form, demo login, server config, theme | `loginInvalidCredentials.test.tsx`, `e2e/ui-consistency.spec.ts` login, role demo, keyboard/focus, 320/390/768/1280/1440, light/dark, lỗi/session expired; auth flow trên `_test` |
| B01 | Shell/primitive theo **variant opt-in** nếu pilot chứng minh cần; giữ default và nav/role | `RootNavigator.test.tsx`, `theme.test.ts`, `ui.test.ts`, `BrandMark.test.tsx`, workspace nav/overflow E2E trên Cashier/Kitchen/Admin, theme persistence và logout |
| B02 | Thu ngân: POS, bàn, hóa đơn/trả hàng, sổ quỹ; chia sub-batch theo một flow để tránh một patch lớn | `cashier-kitchen-flow`, `pos-partial-cancel`, `staff-order-form-layout`, `booking-linked-documents`, `cashbook-linked-*`, `workspace-overflow`; totals/payload/confirm/export/role |
| B03 | KDS ticket/lanes/filters, timing visual, thông tin thiếu hàng | `KdsBoard.test.tsx`, `ui-consistency` KDS, `table-kitchen-live-sync`, `order-state-axes`; REST/Socket transition đúng một lần |
| B04 | QR đặt món, đặt bàn, kiosk; mỗi public flow một sub-batch | `qr-reservation-payment-flow`, `customer-form-layout`, `admin-operations-flow` guest, kiosk tests; token/check-in/payment/permission và không test trên dev/production |
| B05 | Báo cáo cuối ngày/bán hàng/dự báo demo/tài chính; dense table/print | `ReportsWorkspaceScreen.test.tsx`, `DashboardScreen.test.tsx`, `EndOfDayReportScreen.test.tsx`, `reports-audit-browser`, `report-document-trace`, `weekly-forecast`; export/print/đơn vị/period. Demo `SYN-` chỉ mô phỏng |
| B06 | Thực đơn, bảng giá, ưu đãi; table/form/status thật | `ui-consistency` Admin, `admin-operations-flow`, menu/price/voucher tests hiện có; sort/filter/pagination/import/action role |
| B07 | Kho, nhà cung cấp, nhập/trả/kiểm kê/hao hụt; chia theo workspace con | `supplier-management`, `procurement-trace-live`, `admin-form-layout`, inventory unit tests; BOM, tồn, validation, file import/export và trace |
| B08 | Khách hàng, đặt bàn Admin, Nhật ký | `customer-timeline`, `staff-booking-checkout`, `reports-audit-browser`, `audit-navigation-health`; privacy/permissions/long text/filters |
| B09 | Nhân sự, lịch, chấm công, lương, hoa hồng, cài đặt | `account-lock`, `workspace-overflow`, staff form/layout và unit tests nhân sự; quyền, trạng thái, dữ liệu nhạy cảm, modal/form |
| B10 | Cross-role QA, chỉ khi mọi batch trong scope đã đạt | 320/375–390/768/1280/1440+, keyboard, focus, zoom 200%, text spacing, contrast, reduced motion, light/dark, 0/1/nhiều, loading/error/permission, shared consumers, build/lint/type/unit/backend suite/Playwright an toàn |

**Gate cố định mỗi sub-batch:** (0) mode/scope + file/block manifest + dirty checkpoint + baseline critical + môi trường `_test`; (1) diff từng hunk đúng manifest, API/logic/contracts không đổi, target functional tests PASS; (2) keyboard/focus/contrast/reflow/states + ảnh cùng viewport/data; (3) rollback patch riêng khả thi. FAIL hoặc critical NOT TESTED = **CHƯA NGHIỆM THU** và không mở batch phụ thuộc. Nếu thay đổi đỏ cần thiết, dừng, nêu block/rủi ro/test/rollback và xin duyệt riêng. Không hợp thức hóa bằng cách thêm block vào allowlist sau patch.

## 8. Test matrix và ảnh trước/sau cần thu cho mỗi batch

- Ghi revision, branch, dirty paths, environment, role, URL, viewport, theme, data state **trước**. `TEST_DATABASE_URL`/`DATABASE_URL` phải là cùng DB `_test` loopback riêng, không in giá trị, không dùng cổng dev 4000/8081; E2E có mutation. Backend suite chỉ trên DB test riêng. Không seed/migrate/reset tự động trong phiên audit.
- F01–F09: điều hướng/back/query, role, create/edit/confirm trên DB test, error/retry, list/filter/page/export, state persistence, request method/path/payload/count, Socket/cleanup. Chọn case áp dụng theo screen; assert output và side effect, không chỉ nút có mặt.
- F10–F15: keyboard, focus/reading order, text contrast, 320px reflow, touch target, 200% zoom/text spacing, 375–390/768/1280/1440+, dark mode, Vietnamese text dài, shared consumers, console/network/performance trong cùng điều kiện, diff scope/security.
- Chụp **trước/sau** cùng role, viewport, theme, dữ liệu và trạng thái: default, loading, empty, filtered-empty, error, success/pending, disabled, modal và long text khi áp dụng. Không đưa secret, token, tên/số điện thoại khách thật vào ảnh. Ảnh chỉ kiểm visual; flow phải có test/quan sát hành vi riêng.
- Mỗi hàng QA ghi PASS/FAIL/NOT TESTED/N/A + evidence. CI từ xa chỉ ghi PASS nếu run xanh trên commit tương ứng. Không đổi test expectations/snapshot hàng loạt để biến FAIL thành PASS.

## 9. Rollback an toàn

Lưu diff riêng từng batch trong vùng plan/scratch không chứa secret, so sánh với dirty baseline và bảo vệ user edits. Nếu cần rollback, kiểm file chưa có chỉnh sửa chồng lấn, kiểm reverse patch bằng `git apply --reverse --check` trên đúng batch rồi chỉ đảo hunks do batch tạo; nếu overlap, dừng xin hướng dẫn. Không `git reset --hard`, `git clean`, checkout/restore toàn repo, stash, commit/push/deploy. Sau rollback kiểm status/diff và target tests, giữ thay đổi có sẵn trong `TASKS.md` và các untracked directory khác.

**Rollback riêng của phiên audit:** nếu muốn bỏ plan, xác minh `.planning/2026-12-25-ui-ux-redesign-audit-plan/` và `.planning/.active_plan` chưa có chỉnh sửa mới, rồi gỡ đúng artifact do phiên này tạo và đúng dòng “Kế hoạch redesign UI/UX toàn hệ thống” trong `TASKS.md`. Không đảo dòng “Định lượng và hao hụt nguyên liệu” vốn đã dirty trước phiên; không xóa các plan/thư mục untracked khác. Chưa thực hiện rollback.
