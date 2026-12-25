# Progress Log

## Triển khai trên nhánh `codex/portable-ui-redesign-phases`

- Điểm bắt đầu `afa6a2e`. Worktree riêng tạo bằng `scripts/new-agent-worktree.ps1`. Nhánh dùng tiền tố `codex/portable-` vì workflow đồng bộ khác repository bỏ qua tiền tố này.
- MySQL 8.4 ở `127.0.0.1:3436` dùng bản sao offline của snapshot test đã có; đã xác minh cổng, datadir mới, schema và 41 migration. API/web Playwright dùng loopback cổng 4036–4038. E2E Login dùng `crispy_bite_browser_extended_test` có đủ ba tài khoản fixture. Suite backend dùng `crispy_bite_test` trên bản sao. Không đưa biến môi trường, khóa, hay DB vào Git.
- Baseline trước patch: build Expo Web và TypeScript backend đạt. Playwright Login 8/8; Vitest frontend mục tiêu 16/16. Ảnh 390 và 1440 px được chụp trong hai theme. Lượt browser bổ sung trước patch chọn locator tab của Bếp chưa đúng vì Bếp chỉ có một màn; dùng `kds-screen-title` ở lượt sau. Suite backend đang chạy.
- B00: bố cục Login tối đa 960 px, khu thương hiệu nền trung tính theo theme, nút cấu hình máy chủ cao ít nhất 44 px và có tên/role cho trình đọc màn hình. Bảo toàn các handler, bindings, conditions và test ID. Kiểm sau patch lần 1: build, tsc, lint file Login, 8/8 Playwright Login, bản quét 7 viewport × 2 theme, Enter/Space mở modal, Enter rỗng không gửi request, đăng nhập rồi đăng xuất đủ 3 role. Căn lại nội dung banner theo chiều dọc sau khi xem ảnh, cần chạy kiểm cuối trên bản đó.
- Ảnh và log local: thư mục `.local-tools/ui-redesign-b00-evidence/` của workspace gốc.
- Build sau khi căn banner B00 và phần đổi style B01 đạt. Playwright 32/32 (8 Login và 24 shell) sau sửa. Baseline shell 24/24. Script Chromium xác nhận Login 7 viewport × 2 theme, 3 role, keyboard và lỗi bỏ trống. Shell có ảnh trước/sau cho desktop/mobile theo 3 role, chuyển theme giữ qua tải lại và đăng xuất bằng Enter ở cả 6 cấu hình. Typecheck frontend đạt, ESLint 2 file đạt, Vitest frontend 442/442 (113 file).
- `git push --dry-run` xác nhận có thể tạo nhánh portable ở origin. Chưa công bố patch ở thời điểm kiểm.
- B02.1 POS sau sửa: 14/14 ca POS–KDS, hóa đơn và form ở màn hình ngắn. B02.2: 18/18 ca liên kết chứng từ, bảng phiếu quỹ và các lối vào thao tác. B03: 12/12 ca vận hành và 4/4 ca extended cho đồng bộ realtime/trạng thái phục vụ và thanh toán.
- B04: lần chạy đầu 18 ca form đạt, 2 ca giao dịch QR bị guard chặn vì dùng sai tên schema. Sao chép fixture test có sẵn qua MySQL cổng 3436 vào schema `crispy_bite_dot_integration_browser_test` theo option đã có. Sau khi chọn đúng môi trường, 2/2 ca giao dịch baseline và 20/20 ca QR/đặt bàn/kiosk sau sửa đạt. Một mock theme của kiosk còn thiếu token mới, đã thu hẹp bản sửa về các token đang dùng. Vitest toàn frontend đạt lại 442/442, và sáu ca kiosk trên build đã sửa đạt. Ảnh trước được tái lập từ worktree baseline `afa6a2e`, ảnh sau được chụp ở 320/393/1440 px, kiểm không tràn ngang.
- B05–B09: baseline Admin 30/30. Đã áp dụng manifest riêng cho báo cáo, catalog, kho, khách/đặt bàn/nhật ký và nhân sự. Có ảnh desktop/mobile trước/sau và kiểm tab, chuyển theme, đăng xuất bằng bàn phím. Build cuối và typecheck hai phía đạt, frontend Vitest 442/442, ESLint frontend 0 lỗi/13 cảnh báo có sẵn, backend 0 lỗi/2 cảnh báo có sẵn.
- Rà phạm vi diff bằng `scope-check.cjs` trong thư mục bằng chứng local: 23 file TSX, đối chiếu từng style key với manifest. So sánh phần ngoài StyleSheet với bản gốc ở 19 file. Kiểm thủ công bốn phần render/constant giới hạn ở banner Login, tab Thu ngân, gợi ý catalog và màu đường kẻ hóa đơn.
- B10: Playwright extended 12/12, khóa/mở tài khoản 4/4 trên schema clone riêng. Kiểm Login 320/1440 px ở cả hai theme với text spacing override; các vùng chạm lấy mẫu >=44 px, tỷ lệ tương phản thấp nhất trong bốn mẫu chữ là 5,47:1. Kết quả này chỉ áp dụng cho các phần tử đã kiểm. Chrome desktop/mobile chạy trên web. Chưa kiểm thiết bị Android/iOS và trình đọc màn hình.
- Suite MySQL backend được khởi chạy trên bản sao cô lập với timeout mặc định 30 giây. Hai ca phân quyền import menu và một ca phân quyền bulk menu vấp timeout trong hook dựng fixture. Cả ba ca chạy lại đạt trên mã backend gốc `afa6a2e` khi dùng giới hạn hook 60 giây. Không thay hook, assertion, backend hay cấu hình trong repository. Kết quả chạy lại riêng không được tính là một lượt full suite xanh.
- Playwright standard cuối: 144 đạt, 4 skip có điều kiện cho kiểm khóa tài khoản. Bốn ca đó đạt khi chạy riêng. Extended 12 đạt, tổng 160 ca qua trên build cuối. Diff stage gồm 23 file TSX, bốn tài liệu plan và một mục TASKS trên worktree triển khai. Bản ghi của lần push và CI được xác minh theo đúng SHA ở thời điểm bàn giao.

## Session: 2026-12-25

### Current Status
- **Phase:** complete - AUDIT-ONLY
- **Started:** 2026-12-25
- **Mode:** AUDIT-ONLY, không sửa source.

### Actions Taken
- Đọc 15/15 tài liệu spec và `AGENTS.md`, `ARCHITECTURE.md`, `TASKS.md`; lập plan riêng do root plan thuộc nhiệm vụ khác.
- Ghi Git HEAD/branch, dirty paths, kiểm thay đổi sẵn ở `TASKS.md`; không động các untracked directory khác.
- Audit theme/brand, RootNavigator/RoleTabs, 41 screen files, shared UI, Playwright config và README.
- Lập `audit-manifest.md` gồm 11 invariant, xanh/vàng/đỏ, ứng viên B00 Login, inventory 41 screens và batch B00–B10 cùng gates.
- Chụp Login read-only light 390×844 và 1440×900 trong browser context mới; quét DOM/overflow ở 320/390/768/1280/1440, keyboard Tab 390. Ghi AUD-01 `DIV` focusable thiếu role và AUD-02 README nav lệch code.
- Thêm dòng nhiệm vụ riêng vào `TASKS.md`, giữ nguyên dòng inventory yield đã dirty.
- Đối chiếu inventory 41 file `*Screen.tsx` với manifest: thiếu 0 path.
- Validator plan: 5 phase hợp lệ; `git diff --check` exit 0; staged diff trống; `git diff --stat/full` cho thấy `TASKS.md` gồm dòng cũ đã dirty và dòng audit mới, không có source patch. `git status --short` xác nhận plan/ảnh mới là untracked, các untracked directory cũ còn nguyên.

### Test Results
| Test | Expected | Actual | Status |
|------|----------|--------|--------|
| Plan format validator | 5 phase hợp lệ | 5 phase hợp lệ sau cập nhật cuối | PASS |
| Plan completion | 5 phase audit hoàn tất | `ALL PHASES COMPLETE (5/5)` | PASS |
| Frontend typecheck | exit 0 | exit 0 | PASS |
| Frontend lint | 0 lỗi | 0 lỗi, 13 cảnh báo | PASS |
| Frontend Vitest | toàn suite đạt | 113 file, 442/442 test | PASS |
| Backend typecheck | exit 0 | exit 0 | PASS |
| Backend lint | 0 lỗi | 0 lỗi, 2 cảnh báo | PASS |
| Login read-only browser | tải và không tràn ngang toàn trang ở 5 viewport | DOM control chính có mặt, scrollWidth = clientWidth | PASS giới hạn login/hiện diện; không là flow E2E |
| Backend MySQL/Playwright | môi trường `_test` độc lập | Biến target DB/E2E chưa có; cổng dev 4000/8081 đang nghe | NOT TESTED |
| Ảnh sau/CI từ xa | chỉ khi có patch/commit | Không có patch source/commit | N/A |
| Git diff check | không có whitespace/conflict mới | exit 0 | PASS |
| Git patch scope | chỉ tài liệu audit của phiên này và dòng TASKS mới | `git diff --name-only` chỉ `TASKS.md`; plan/ảnh ở untracked directory riêng; dòng inventory yield dirty từ trước còn nguyên | PASS cho scope audit |

### Errors
| Error | Resolution |
|-------|------------|
| Git dubious ownership | `git -c safe.directory=...` từng lệnh đọc, không sửa global config. |
| `rg --files` chỉ thấy README spec do `docs/` ignored | Dùng `Get-ChildItem -Force` và đọc trực tiếp 15 file. |
| `npm` không có trong PATH | Chạy local Node binary cho typecheck/lint/Vitest, ghi khác biệt môi trường. |
| Lệnh lint đầu từ `frontend/` dùng sai đường dẫn `node_modules` | Chạy lại đúng `..\node_modules\eslint\bin\eslint.js`, exit 0. |
| Patch đầu delete/add plan cùng đường dẫn bị từ chối | Dùng patch update, validator lần đầu đạt. |

## 2026-12-25 — Phase 10: Lịch làm việc thiếu chính sách

- Tái hiện HTTP 500 khi thiếu thiết lập nền, thiếu chính sách Ngày làm việc hoặc chính sách bắt đầu sau thứ Hai của tuần đã chọn.
- API tuần trả HTTP 409 với mã `SCHEDULE_WORKWEEK_POLICY_MISSING` và cho biết chi nhánh đã có thiết lập nền hay chưa. Màn hình mở thẳng mục Ngày làm & Nghỉ khi có thiết lập nền, hoặc hướng dẫn liên hệ quản trị hệ thống để khôi phục thiết lập nền.
- Ba ca hồi quy API mới đều lỗi ở baseline và đạt sau bản sửa. 83 ca lịch và thiết lập nhân viên qua 10 file test backend đạt trên MySQL test riêng. Toàn bộ 444 ca frontend qua 113 file đạt. Typecheck hai workspace, lint các file đổi và build web đạt.
- Playwright Chrome trên DB E2E riêng xác nhận cảnh báo và điều hướng ở 390 và 1440 px. Tạo chính sách trong UI trả 201. Tuần có hiệu lực trả 200 và đủ 7 ngày. Ảnh kiểm thử lưu local ngoài patch.
- Rollback bằng commit revert riêng của bản sửa nếu cần. Bản sửa không kèm migration. Các ghi dữ liệu kiểm thử giới hạn trong DB test.
