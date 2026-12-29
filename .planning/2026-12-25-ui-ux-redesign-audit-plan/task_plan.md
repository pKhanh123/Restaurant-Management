# Kế hoạch audit và triển khai có kiểm soát UI/UX toàn hệ thống

## Goal
Lập baseline, danh mục bất biến và change manifest theo file/block để có thể redesign UI theo từng batch, chỉ trong scope được giao và với bằng chứng hồi quy trước/sau.

## Scope và cổng quyền
- Phiên hiện tại: **AUDIT-ONLY**. Chỉ sửa tài liệu kế hoạch/audit và dòng nhiệm vụ trong `TASKS.md`; không sửa mã, cấu hình, dependency, backend, dữ liệu hay hành vi người dùng.
- PILOT/IMPLEMENT chỉ bắt đầu khi người dùng giao mode và scope màn hình rõ ràng. Allowlist cho mã nguồn ở giai đoạn này là **rỗng**; manifest ứng viên không phải quyền sửa.
- Không commit/push/deploy, không đụng production, không tạo dữ liệu giả. Giữ thay đổi có sẵn của người khác.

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
Chờ người dùng giao rõ mode PILOT/IMPLEMENT và scope; trước patch đo lại baseline trên môi trường `_test` cô lập.

## Current Phase
Phase 5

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

## Kế hoạch thực thi sau khi có scope PILOT/IMPLEMENT
1. Chốt một role/flow/màn hình, viewport và mode; xác nhận chủ sở hữu, breakpoint, trạng thái quan trọng. Tạo manifest allowlist **file và block** cho batch đó; mặc định phần còn lại khóa.
2. Đo baseline trên đúng commit/worktree và môi trường test cô lập: typecheck/lint/unit liên quan, Playwright flow, ảnh các trạng thái desktop/mobile, keyboard, responsive, console/network. Ghi rõ NOT TESTED nếu thiếu điều kiện.
3. PILOT chỉ sửa style/tokens/layout của một màn hình cùng shared component tối thiểu. Với JSX/DOM/shared CSS (vàng), kiểm event, ref, key, focus, conditional rendering, responsive và blast radius trước khi sửa.
4. Mỗi batch nhỏ: thay presentation theo manifest; xem diff sau từng batch; chạy test liên quan và đối chiếu ảnh trước/sau. Không mở rộng sang logic, API, validation, route, state, handler, security, dependency hay backend.
5. Chỉ mở batch tiếp khi gates qua: đúng allowlist, invariants có bằng chứng, critical flow PASS, keyboard/responsive/states đạt, không regression mới. FAIL hay critical NOT TESTED = chưa nghiệm thu; dừng và sửa trong scope hoặc rollback hunk/file riêng.
6. Trước bàn giao: typecheck, test, lint, Playwright áp dụng, `git diff --check/stat/full`, status kể cả untracked; báo patch, kết quả, hạn chế, cách rollback. Không gọi CI từ xa là PASS nếu chưa có run xanh ở commit tương ứng.

## B02 · Không gian bán hàng của Thu ngân

Người dùng yêu cầu triển khai sau khi rà soát bốn ảnh tham khảo. Phạm vi đợt này gồm ba tab trong Bán hàng, một khung đơn và tạo khách nhanh.

| Bước | Nội dung và tiêu chí nghiệm thu | Trạng thái |
|----------|----------|----------|
| 1 | Giữ POS làm màn chính và hiển thị Thực đơn mặc định. Sơ đồ bàn lọc khu vực/trạng thái, chọn bàn trống chuyển sang Thực đơn, chọn bàn có đơn mở đúng mã đơn. Đổi tab giữ món, bàn, khách, voucher. Xác nhận trước khi gán giỏ đang nhập cho bàn/loại đơn khác. Trên mobile mở đơn toàn màn. | Đạt Playwright desktop/mobile |
| 2 | Đơn giao dùng danh sách hóa đơn lọc `DELIVERY`, hiển thị riêng tiến độ và thanh toán. Mở chi tiết đúng đơn trong khung bên phải. Giữ quy tắc trạng thái, thu tiền và điều kiện gửi bếp hiện tại. | Đạt API và Playwright desktop/mobile |
| 3 | Tìm khách tại khung đơn và thêm nhanh bằng tên/số điện thoại. Dùng API riêng giới hạn trường và vai trò Thu ngân/Admin. Số trùng cho phép chọn hồ sơ hiện hữu, đưa phản hồi ngay trong form và giữ đơn đang nhập. | Đạt API và Playwright desktop/mobile |
| 4 | Chạy typecheck, lint, test quyền và trùng số, Playwright desktop/mobile cho luồng đổi tab và hồi quy Thu ngân–Bếp. Dùng môi trường MySQL test biệt lập. | Đạt local. Typecheck hai phía, lint file đổi, build web, Vitest frontend 442/442, Vitest backend 1.341/1.341 và Playwright 20/20. |

Mở rộng `POSScreen` để dùng lại giỏ, voucher, modifier và checkout. Tab Bàn và Đơn hàng cấp vai trò tiếp tục cung cấp chức năng vận hành và chứng từ chuyên sâu. Khung phải có thể hiển thị giỏ hoặc chi tiết đơn đã tạo, với nút quay lại giỏ. Tạo khách nhanh lưu hồ sơ cá nhân tối thiểu. Địa chỉ giao tiếp tục lưu trên đơn. Giao diện dùng màu và thành phần có sẵn của Crispy Bite.

Kiểm tra thực tế xác nhận schema lọc hóa đơn cần thêm `DELIVERY`. Bố cục thấp dùng hàng tab gọn để khu món còn đủ chiều cao và giữ tổng tiền/nút xác nhận ở đáy. Ảnh và trace lỗi ban đầu lưu trong `.local-tools/pos-three-tabs-20261229145916/`, cùng bốn ảnh từ build cuối chạy trên dữ liệu mẫu.

- Frontend sửa `POSScreen.tsx`, thêm `PosWorkspacePanes.tsx` và `PosCustomerField.tsx`, bổ sung API tại `frontend/src/api/customers.ts`.
- Backend thêm endpoint POS giới hạn trường trong module `customers` và bổ sung `DELIVERY` trong `orders/order-invoice.schemas.ts`. Hai bộ test API liên quan đạt 8/8.
- Chạy `tsc --noEmit` cho frontend/backend, ESLint trên tệp nguồn đổi, `expo export --platform web` và `vitest run` frontend. Rerun toàn bộ backend với `vitest run --shard=N/4 --fileParallelism=false --testTimeout=30000 --hookTimeout=30000`; bốn nhóm lần lượt đạt 430, 330, 286 và 295 ca trên bốn schema MySQL 8.4 test riêng.
- `playwright test cashier-kitchen-flow staff-booking-checkout staff-order-form-layout pos-workspace` đạt 20/20. Test POS tạo khách và voucher trên dữ liệu mẫu, đổi tab rồi đối chiếu `tableId`, `customerId` và `voucherCode` trong đơn đã gửi. Kiểm tra bố cục tới 320 × 440. CI GitHub và ứng dụng Expo native chưa được xác minh.

### Chỉnh hình thức phục vụ của đơn đã tạo

- Cho Thu ngân/Admin chuyển một đơn POS đang mở sang bàn trống. Đổi loại đơn hoặc cập nhật thông tin giao chỉ khi đơn chưa thu tiền, chưa bắt đầu chế biến và chưa duyệt trả sau. Đơn gắn lượt đặt hoặc đơn tự đặt của khách theo luồng riêng.
- Khóa bàn và đơn theo cùng thứ tự với thanh toán/Bếp, kiểm phiên bản đơn khi lưu. Giữ món, khách, voucher, giá món và VAT. Chỉ điều chỉnh phần phí giao trong tổng tiền. Lưu thay đổi và nhật ký trong cùng giao dịch, phát thông báo sau commit.
- Đặt nút chỉnh trong chi tiết POS và chi tiết Đơn hàng để mở lại đơn mang đi. Dùng dữ liệu giao hiện có gồm địa chỉ, đối tác và phí. Hóa đơn tải lại khi nhận thông báo thay đổi hình thức, đồng thời dùng luồng thu tiền hiện có cho đơn giao với tổng mới.

- Kiểm chứng `tsc --noEmit` hai workspace, ESLint tệp đổi (0 lỗi, cảnh báo có sẵn) và `expo export --platform web`. Vitest backend 1.345/1.345 trên bốn schema MySQL 8.4 test, frontend 442/442. Ca API xác nhận chỉ chuyển đơn được chọn, giữ bàn khi còn đơn chờ xác nhận thanh toán và từ chối phiên bản cũ. Đối chiếu giá đã chốt, voucher, tồn và giao dịch thu trước/sau chuyển.
- Playwright `order-fulfillment-edit`, `cashier-kitchen-flow`, `staff-booking-checkout`, `pos-workspace` đạt 10/10. Hai phiên Thu ngân và một phiên Bếp đồng bộ bàn nguồn/đích; kiểm đơn vào/rời danh sách Đơn giao và Bếp theo loại mới, rồi thu tiền từ Hóa đơn. Lưu ảnh/trace kiểm thử trong `.local-tools/pos-three-tabs-20261229145916/`. API và bundle cuối đã được nạp ở cổng 4000. Chưa xác minh CI GitHub hoặc Expo native.

**Trạng thái:** Hoàn thành local.

## B06 · Căn chỉnh danh sách Thực đơn quản trị

Mục tiêu là dễ quét nhiều món và thao tác ngay trên từng dòng. Dùng palette, Inter cho nội dung và Barlow Condensed cho tiêu đề/số liệu hiện có. Desktop đặt mã món, ảnh/tên, nhóm, tùy chọn, trạng thái, giá và thao tác trên cùng lưới. Trạng thái có khoảng cách riêng, giá canh phải, tiêu đề bám theo khi cuộn. Màn hẹp dùng thẻ món, thu gọn bộ lọc phụ và đưa nhóm món, nhập, xuất vào nút thao tác để dành chỗ cho danh sách.

Phạm vi mã thuộc `MenuManagementScreen.tsx`. Nghiệm thu bằng đối chiếu ảnh desktop/mobile, kiểm khung cột và luồng tìm/chọn/chỉnh món trên môi trường riêng. Kiểm lại màn hình tại cổng 4000 sau khi đưa build web mới vào chạy.

Đã kiểm bằng `tsc --noEmit`, ESLint trên `MenuManagementScreen.tsx`, Vitest frontend 442/442 và `expo export --platform web`. Playwright đạt 13/13 với các spec `admin-menu-layout`, `admin-form-layout`, `admin-operations-flow` và ca Admin trong `ui-consistency`. Đo cột ở 1120/1440 px, kiểm tiêu đề khi cuộn, lọc/tìm/chọn/sửa món và thao tác ở viewport từ 320 px. Ảnh trước ở `menu-layout-before`, ảnh desktop/mobile cuối là `thuc-don-desktop.png` và `thuc-don-mobile.png` trong `.local-tools/pos-three-tabs-20261229145916/`. Đã xác minh trang ở cổng 4000 trả bản web từ build cuối. CI GitHub và Expo native chưa được xác minh.

**Trạng thái:** Hoàn thành local.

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
