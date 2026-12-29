# Phát hiện audit UI/UX redesign

## Yêu cầu và trạng thái
- Phiên này AUDIT-ONLY. Người dùng yêu cầu plan chi tiết cho toàn hệ thống, chưa cấp route/mode PILOT hay IMPLEMENT. Allowlist mã nguồn hiện tại rỗng.
- Root `task_plan.md` thuộc nhiệm vụ cũ; nhiều plan `.planning/` đang tồn tại. Đã khởi tạo plan riêng.
- Git báo dubious ownership; lệnh đọc dùng `git -c safe.directory='D:/Du An/Restaurant-Management'` theo lệnh, không đổi global config.
- Trạng thái Git ban đầu: nhánh `codex/portable-operational-ui-20261215`, `TASKS.md` đã modified bởi công việc khác; nhiều thư mục `.planning/` và `backend/test-staff-layout-*` untracked. Không sửa/xóa chúng.

## Quy tắc cứng từ playbook (đã đọc đủ 15/15)
- `MASTER_PROMPT.md`: UI-only không phải business refactor; audit brand/flow/repo trước; thiếu scope/mode thì AUDIT-ONLY. Không bịa dữ liệu, KPI, action, asset, thành công kiểm thử.
- `CODE_PROTECTION.md`: lập invariant theo input/điều kiện → action → output/side effect → nơi kiểm. Khóa logic, API/DB, auth/RBAC, routing/query, state/lifecycle/key, forms, table, integrations, public contracts. Không động production hay secret.
- `CHANGE_BOUNDARIES.md`: cấp quyền theo file **và block**, default deny. Xanh presentation scoped; vàng DOM/JSX/shared/theme/responsive chỉ khi baseline, target tests, blast radius, rollback; đỏ logic/API/auth/state/validation/routing/config/dependency/CI/production cần duyệt riêng.
- `SAFE_REFACTORING.md`: ưu tiên CSS scoped, rồi class/variant presentation, sau đó mới markup có kiểm soát; không remount stateful components, đổi form owner/semantics/event, ẩn action mobile hoặc gây CSS clipping.
- `REGRESSION_TESTING.md`: baseline và post cùng revision/môi trường/role/data; static, unit, integration/E2E, manual và visual là tầng khác nhau. F01–F15 là test matrix. Critical FAIL/NOT TESTED chặn nghiệm thu.
- `GIT_SAFETY.md`: ghi Git baseline và dirty paths; review từng hunk; không reset/clean/stash/commit/push/deploy; rollback chỉ patch của mình sau dry-run và kiểm overlap.
- `QA_CHECKLIST.md`: Gate 0 trước code, Gate 1 scope/invariant, Gate 2 business/a11y; WCAG 2.2 AA là mục tiêu, gồm keyboard/focus/contrast/reflow 320/target 24px/zoom/text spacing. PASS phải có bằng chứng; screenshot không chứng minh flow.
- `AGENT_WORKFLOW.md`: audit → định hướng → pilot → batch → QA → bàn giao, từng batch có manifest/checkpoint/gate.
- `DESIGN_PRINCIPLES.md`: hierarchy và mật độ theo tác vụ; table giữ khả năng so sánh; một action chính theo ngữ cảnh; ngôn ngữ Việt cụ thể. Ghi quyết định theo vấn đề → bằng chứng → tác vụ → giải pháp → trade-off → kiểm chứng.
- `UI_SPEC.md`: giá trị palette/font/spacing là ví dụ, không ghi đè brand hiện hữu. Token toàn cục, z-index, overflow, breakpoint, visibility là vàng nếu ảnh hưởng consumers; kiểm cả 320/375–390/768/1280/1440+.
- `COMPONENT_SPEC.md`: giữ primitives và contracts; kiểm trạng thái default/hover/focus/active/disabled/loading/error/success; table/form/dialog/menu có keyboard và semantics tương ứng.
- `ANTI_AI_PATTERNS.md`: không lạm dụng gradient/glass/glow/card/pill/badge/copy sáo mòn, nhưng không xóa status/CTA có nghĩa chỉ vì thẩm mỹ.
- `APPLICATION_GUIDE.md`: chọn pilot theo flow hay dùng hoặc có lỗi, scope seam rõ; không đổi sang dataset/app giả. Ví dụ trong file là minh họa không phải repo này.
- `SOURCES.md`: phân biệt chuẩn WCAG, pattern design system, khuyến nghị mẫu và thẩm mỹ. Không coi palette hay rubric mẫu là chứng nhận.

## Repo context ban đầu
- `ARCHITECTURE.md`: Expo React Native + Web, frontend theo `features/` và `navigation/`, `api/` REST/JWT, Socket.IO; backend Express/Prisma/MySQL. POS, KDS, admin, báo cáo là các nhóm flow.
- `TASKS.md` đã có các việc song song và ghi kết quả Playwright 25/12 trên snapshot trước đó; không được gọi các kết quả cũ là baseline của phiên này khi chưa chạy lại.
- `docs/ui-ux/ui-ux-redesign-spec/` có 15 file thật trên đĩa; `rg --files` chỉ trả README do trạng thái ignore, nên phải đọc bằng đường dẫn trực tiếp.
- Git HEAD `afa6a2e244c871cc3a19c8f6a7e13a71cd63fd20`, branch `codex/portable-operational-ui-20261215`; staged diff trống. `TASKS.md` có một dòng sửa sẵn về inventory yield; giữ nguyên. Các thư mục untracked thuộc việc khác không đụng.
- `frontend/src/navigation/RootNavigator.tsx` phân nhánh kiosk `/kiosk-cham-cong`, booking `/dat-ban`/query, QR guest token/table, login, rồi role tabs. Toàn bộ phần parse URL, auth/session và điều kiện nhánh là **đỏ**.
- `frontend/src/navigation/RoleTabs.tsx` có tabs theo `CASHIER` (5), `KITCHEN` (1), `ADMIN` (12), nav desktop/mobile, role/theme/logout và cash document deep links. `tabsByRole`, `selectTab`, `openCashDocument`, active state, permissions và handlers là **đỏ**; layout/StyleSheet và brand plate là ứng viên **vàng** vì shared shell/blast radius rộng.
- Brand có SVG/icon trong `frontend/assets/brand/`; `README.md` nói Barlow Condensed cho wordmark/mã đơn/số bàn/tiêu đề, Inter cho nội dung. Theme hiện có nền ấm, đỏ `#B42318`, cam `#C66A15`, light/dark và KITCHEN mặc định dark; không thay bằng palette xanh ví dụ của spec.
- `frontend/src/theme/colors.ts`, `typography.ts`, `spacing.ts`, `frontend/src/ui/tokens.ts` và `ThemeContext` là shared/global, mặc định **vàng** nếu định sửa; `storageKeyForRole` và theme persistence là **đỏ**.
- UI primitives hiện có: `BrandMark`, `AppIcon`, `Button`, `Field`, `Surface`, `StatusBadge`, `ScreenHeader`, `Feedback`, `WebPresentation`, `OrderQuantityInput`. Tất cả prop/handler/test ID giữ nguyên; đổi shared presentation phải audit consumers.
- E2E có 32 spec và Playwright config chỉ định 1280×800 Desktop Chrome, 393×851 Mobile Layout, screenshot/trace khi fail; viewport 320/375/768/1440+ và before/after cần bổ sung có chủ đích khi triển khai. README yêu cầu DB `_test` độc lập và API/web E2E cổng riêng; test E2E có side effect.
- Runtime hiện thấy Node `v24.24.0`, `node_modules` tồn tại; `npm` không nằm trong PATH của PowerShell phiên này. Chưa chạy baseline test.
- README mô tả desktop từ 1200px có navigation trái, nhưng `RoleTabs.tsx` hiện render cashier tabs trong command bar và Admin dạng thanh ngang phía trên. Cần lấy code/browser hiện tại làm baseline, ghi README là chỗ cần đối chiếu; không đổi nav theo mô tả cũ khi chưa có scope.
- README quy ước target ≥44px, POS/KDS chính 52px; theme sáng theo Login/khách/thu ngân/Admin, KITCHEN tối mặc định và lưu preference theo role. `ThemeContext.tsx` có storage và coordinator nên khóa toàn bộ logic persistence.
- E2E Playwright có flow login/POS/KDS/QR/Admin, đồng thời có tests layout form và overflow. Cấu hình E2E ghi dữ liệu, yêu cầu instance MySQL riêng `_test`; hiện chỉ thấy cổng ứng dụng dev 4000/8081 đang listen, không sử dụng để test side effects.
- `node_modules/.bin/tsc.cmd` và `vitest.cmd` có sẵn dù `npm` không nhận trong PATH. Node hiện có `v24.24.0` khác README/engines `v24.19.0`; lệnh kiểm tĩnh có thể chạy qua local binaries và ghi khác biệt môi trường.

## Baseline đã kiểm tại HEAD hiện tại
| Hạng mục | Lệnh/môi trường | Kết quả | Giới hạn |
|---|---|---|---|
| Frontend typecheck | `node node_modules/typescript/bin/tsc --noEmit -p frontend/tsconfig.json` | PASS, exit 0 | Node 24.24.0 khác bản khóa 24.19.0. |
| Frontend lint | `node ..\node_modules\eslint\bin\eslint.js src --ext .ts,.tsx` từ `frontend/` | PASS exit 0, 0 lỗi/13 cảnh báo | Cảnh báo cũ không sửa trong UI task. |
| Frontend unit | `node ..\node_modules\vitest\vitest.mjs run` từ `frontend/` | PASS exit 0, 113 file/442 test | React test renderer in cảnh báo deprecated. |
| Backend typecheck | `node node_modules/typescript/bin/tsc --noEmit -p backend/tsconfig.json` | PASS, exit 0 | Không chứng minh DB/API runtime. |
| Backend lint | `node ..\node_modules\eslint\bin\eslint.js src --ext .ts` từ `backend/` | PASS exit 0, 0 lỗi/2 cảnh báo | Không sửa backend. |
| Backend MySQL suite | Cần `TEST_DATABASE_URL` `_test` riêng | NOT TESTED | Biến chưa có trong shell; suite có thể dọn bảng. |
| Playwright E2E | Cần web/API cổng riêng và MySQL `_test` riêng | NOT TESTED | Biến `TEST_DATABASE_URL`, `DATABASE_URL`, `PLAYWRIGHT_BASE_URL` chưa có; cổng 4000/8081 là dev đang nghe. |
| Ảnh login trước | Chromium Chrome context trắng, GET `http://127.0.0.1:8081`, viewport 390×844 và 1440×900 | Đã chụp, tải trang thành công | Chỉ login light, không xác nhận đăng nhập hay nghiệp vụ; không có ảnh sau vì không sửa UI. |

Ảnh: `baseline-login-390.png`, `baseline-login-1440.png` trong thư mục plan. Quan sát: nền trung tính ấm, logo đỏ/cam, hai cột desktop và một cột mobile; form/role demo/đổi theme/cấu hình server còn thấy ở cả hai viewport. Chưa đo contrast, zoom, dark mode; không ghi PASS cho các mục đó.
- Browser read-only Login: 320/390/768/1280/1440 CSS px có `documentElement.scrollWidth === clientWidth`; username, password, login và ba demo controls có trong DOM ở cả năm viewport. Đây chỉ là kiểm hiện diện/overflow, không chứng minh flow.
- Server dev ở 8081 đã chạy sẵn trước phiên; chưa chứng minh bundle đang phục vụ được build từ HEAD `afa6a2e`. Ảnh/DOM là quan sát của app đang phục vụ, không thể thay thế baseline tái lập từ build/test instance cô lập trước PILOT.
- Keyboard Tab ở 390px đi qua cấu hình server, theme, banner server, username, password, login và ba demo controls. **Phát hiện AUD-01:** banner server là `DIV` focusable (`tabindex=0`) nhưng không có `role`; code `LoginScreen.tsx` Pressable banner không đặt `accessibilityRole`. Cần kiểm keyboard Enter/Space và screen reader trước khi đổi markup; ứng viên vàng cho pilot, chưa sửa.
- Có 41 file `*Screen.tsx` trong `frontend/src/features`, tổng 130 file TSX ở features; số này là inventory file, không khẳng định 41 route độc lập. `AdminScreen.tsx` không thấy consumer trong `frontend/src` ngoài chính file đó, nên chưa tự đưa vào rollout active.
- `frontend/src/features/reports/ReportsWorkspaceScreen.tsx` có năm section (`end-of-day`, `sales`, `forecast`, `goods`, `finance`) trong một tab Admin; `EmployeeWorkspaceScreen.tsx` có sáu section. Nhiều màn con không phải route URL riêng.
- `docs/ui-ux/ui-ux-redesign-spec/` đang bị `.gitignore` mục `docs/` bỏ qua, nên spec hiện là đầu vào local, không mặc định nằm trong patch Git.

## Vấn đề gặp phải
| Vấn đề | Xử lý |
|---|---|
| Git từ chối `status`/`diff` do ownership | Dùng ngoại lệ safe.directory theo lệnh. |
| Patch delete/add cùng file plan bị từ chối | Dùng một patch update, validate định dạng plan thành công. |

## Nguồn
- `docs/ui-ux/ui-ux-redesign-spec/` (15 file)
- `AGENTS.md`, `ARCHITECTURE.md`, `TASKS.md`
