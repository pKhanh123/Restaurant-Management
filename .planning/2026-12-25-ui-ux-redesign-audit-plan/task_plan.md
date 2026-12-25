# Kế hoạch audit và triển khai có kiểm soát UI/UX toàn hệ thống

## Goal
Lập baseline, danh mục bất biến và change manifest theo file/block để có thể redesign UI theo từng batch, chỉ trong scope được giao và với bằng chứng hồi quy trước/sau.

## Scope và cổng quyền
- Phiên triển khai: người dùng giao thực hiện kế hoạch theo từng phase và commit/push sau khi xong. Bắt đầu bằng PILOT B00 Login, rồi mở từng batch B01–B10 khi gate tương ứng đạt. Worktree riêng trên nhánh `codex/portable-ui-redesign-phases`.
- Phiên AUDIT-ONLY trước đã hoàn tất. Các batch triển khai dùng allowlist mới trong manifest và giữ các ranh giới UI-only.
- Phạm vi vận hành là worktree riêng và bản sao dữ liệu test có sẵn. Quyền commit/push áp dụng cho nhánh bàn giao của task.

## Artifacts
- `audit-manifest.md`: checkpoint, brand/flow, issue log, 11 invariant, ranh giới xanh/vàng/đỏ, inventory 41 screen files, batch B00–B10 và test/rollback gates.
- `findings.md`: bằng chứng code, lệnh và kết quả baseline; `progress.md`: nhật ký phiên.
- `baseline-login-390.png`, `baseline-login-1440.png`: ảnh read-only từ dev server đang chạy, chưa xác nhận bundle tương ứng HEAD.

## Tiêu chí nghiệm thu phiên AUDIT-ONLY
- [x] Đọc đủ 15 tài liệu spec; đối chiếu `AGENTS.md`, `ARCHITECTURE.md`, `TASKS.md`.
- [x] Ghi snapshot Git, brand, kiến trúc UI, route/role/flow, test và giới hạn baseline có bằng chứng.
- [x] Liệt kê invariant và ma trận xanh/vàng/đỏ; lập manifest ứng viên theo file và block, ghi các block khóa.
- [x] Viết kế hoạch PILOT → batch IMPLEMENT → QA → rollback, có stop gates và bằng chứng tối thiểu.
- [x] Kiểm diff của chính tài liệu audit, cập nhật `TASKS.md`, bàn giao kết quả và phần chưa kiểm chứng.

## Next Step
Đối chiếu kết quả CI của commit sửa Lịch làm việc trên GitHub theo đúng SHA.

## Current Phase
Phase 10

## Phases

### Phase 1: Nắm quy tắc và trạng thái ban đầu
- [x] Đọc đủ spec, ưu tiên bảy tài liệu bảo vệ và QA.
- [x] Đối chiếu hướng dẫn repo, Git status và thay đổi có sẵn.
- [x] Ghi phát hiện vào `findings.md`.
**Status:** complete

### Phase 2: Audit code và baseline an toàn
- [x] Lập bản đồ brand, theme, shared components, role/route và các flow chính bằng code/test hiện có.
- [x] Xác định lệnh kiểm chứng, môi trường test cô lập, khả năng chụp ảnh trước/sau; không chạy luồng ghi dữ liệu khi chưa xác minh an toàn.
- [x] Ghi baseline PASS/FAIL/NOT TESTED với bằng chứng tương ứng.
**Status:** complete

### Phase 3: Invariant, manifest và rollout plan
- [x] Viết invariant nghiệp vụ/kỹ thuật/UI cần giữ.
- [x] Lập danh sách ứng viên file/block theo xanh/vàng/đỏ, ghi blast radius và block bị khóa.
- [x] Thiết kế PILOT một màn hình, batch theo flow/role, phép thử và điều kiện dừng/rollback.
**Status:** complete

### Phase 4: Kiểm chứng tài liệu audit
- [x] Đối chiếu plan với spec và repo để loại bỏ scope ngầm định.
- [x] Chạy kiểm tra định dạng plan, `git diff --check`, đọc `git diff --stat`, `git diff` và `git status --short`.
- [x] Cập nhật `TASKS.md` và log kết quả thực tế.
**Status:** complete

### Phase 5: Bàn giao audit
- [x] Báo link plan, manifest, baseline, hạn chế và rollback tài liệu.
- [x] Nêu rõ điều kiện đầu vào để bắt đầu PILOT/IMPLEMENT về sau.
**Status:** complete

### Phase 6: PILOT B00 Login
- [x] Xác minh Git checkpoint, môi trường test và baseline Login.
- [x] Triển khai các block B00 đã liệt kê trong manifest.
- [x] Kiểm invariant, ảnh trước/sau, keyboard và hồi quy trên đúng build.
**Status:** complete

### Phase 7: B01–B04 Shell và luồng vận hành
- [x] B01: mở manifest cho shell, kiểm navigation/toggle/keyboard/theme theo 3 role.
- [x] B02: kiểm baseline và triển khai từng phần Thu ngân.
- [x] B03: kiểm baseline và triển khai Bếp.
- [x] B04: kiểm baseline và triển khai khách/kiosk.
**Status:** complete

### Phase 8: B05–B09 Luồng quản trị
- [x] Mở manifest và triển khai từng nhóm: báo cáo, catalog, kho, khách/đặt bàn/nhật ký, nhân sự.
- [x] So sánh ảnh Admin và kiểm giao diện/điều hướng trên các viewport áp dụng.
- [x] Chạy typecheck, lint, frontend Vitest và các ca extended liên quan.
**Status:** complete

### Phase 9: B10 QA và bàn giao
- [x] Rà soát QA web liên vai trò, diff, Git status và giới hạn nghiệm thu.
- [x] Chuẩn bị patch đã qua kiểm thử để commit và push nhánh triển khai.
**Status:** complete

CI từ xa là bước xác minh sau push. Kết quả suite MySQL local và các lần chạy lại được ghi riêng, không suy ra từ kiểm thử web.

### Phase 10: Xử lý lịch làm việc thiếu chính sách
- [x] Trả lỗi 409 có mã riêng cho tuần thiếu chính sách hiệu lực. Giữ hành vi tuần có cấu hình và quyền truy cập hiện tại.
- [x] Hướng dẫn quản trị cấu hình Ngày làm việc, mở đúng tab thiết lập khi có dữ liệu nền.
- [x] Kiểm API trên MySQL test, giao diện trên Chrome và chạy các kiểm tra liên quan.
- [x] Rà diff và ghi kết quả local trong [tiến độ](progress.md).
**Status:** complete

Phase 10 là bản sửa API và giao diện được duyệt riêng. Commit và push trên nhánh triển khai. Đối chiếu kết quả từ xa trên GitHub Actions theo SHA của bản sửa.

## Kế hoạch thực thi sau khi có scope PILOT/IMPLEMENT
1. Chốt một role/flow/màn hình, viewport và mode; xác nhận chủ sở hữu, breakpoint, trạng thái quan trọng. Tạo manifest allowlist **file và block** cho batch đó; mặc định phần còn lại khóa.
2. Đo baseline trên đúng commit/worktree và môi trường test cô lập: typecheck/lint/unit liên quan, Playwright flow, ảnh các trạng thái desktop/mobile, keyboard, responsive, console/network. Ghi rõ NOT TESTED nếu thiếu điều kiện.
3. PILOT chỉ sửa style/tokens/layout của một màn hình cùng shared component tối thiểu. Với JSX/DOM/shared CSS (vàng), kiểm event, ref, key, focus, conditional rendering, responsive và blast radius trước khi sửa.
4. Mỗi batch nhỏ: thay presentation theo manifest; xem diff sau từng batch; chạy test liên quan và đối chiếu ảnh trước/sau. Không mở rộng sang logic, API, validation, route, state, handler, security, dependency hay backend.
5. Chỉ mở batch tiếp khi gates qua: đúng allowlist, invariants có bằng chứng, critical flow PASS, keyboard/responsive/states đạt, không regression mới. FAIL hay critical NOT TESTED = chưa nghiệm thu; dừng và sửa trong scope hoặc rollback hunk/file riêng.
6. Trước bàn giao: typecheck, test, lint, Playwright áp dụng, `git diff --check/stat/full`, status kể cả untracked; báo patch, kết quả, hạn chế, cách rollback. Không gọi CI từ xa là PASS nếu chưa có run xanh ở commit tương ứng.

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| Tạo plan riêng `.planning/2026-12-25-ui-ux-redesign-audit-plan/` | Root plan và nhiều plan khác đang thuộc nhiệm vụ khác. |
| Giữ phiên này AUDIT-ONLY | Người dùng chưa giao scope/mode PILOT hay IMPLEMENT. |
| Dùng `git -c safe.directory=...` chỉ trong lệnh đọc | Git báo dubious ownership; tránh đổi cấu hình toàn cục. |

## Errors Encountered
| Error | Resolution |
|-------|------------|
| `git` từ chối repository do dubious ownership | Dùng ngoại lệ `safe.directory` theo từng lệnh Git đọc. |
| Lần đầu cập nhật plan bằng patch delete/add cùng đường dẫn thất bại | Dùng một patch update duy nhất. |
| `rg --files` không liệt kê spec do `docs/` bị Git ignore | Dùng `Get-ChildItem -Force` và đọc trực tiếp 15 file. |
| `npm` không có trên PATH phiên shell | Dùng local Node binaries cho typecheck, lint, Vitest; ghi khác biệt Node version. |
| Lệnh lint đầu từ `frontend/` dùng sai đường dẫn `node_modules` | Chạy lại với `..\node_modules\eslint\bin\eslint.js`, exit 0. |
