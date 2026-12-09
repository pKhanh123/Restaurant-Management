# Progress Log — dự báo nhu cầu nhà hàng

## Session: 2026-12-07
- Đã đọc giao thức đánh giá được người dùng chốt.
- Đã cài planning-with-files; khởi tạo PLAN_ID 2026-12-07-restaurant-demand-forecast.
- Đã giữ nguyên bộ tệp kế hoạch cũ ở root.
- Đã ghi plan 7 giai đoạn, ghi nguồn dữ liệu và giới hạn HAVI.
- Chưa bắt đầu viết mô hình, thay đổi API hoặc giao diện.
- Bước tiếp theo: kiểm số ngày và số lượng đơn/món thực trong database phù hợp, ghi kết quả vào findings.md.

- Đã rà soát 22 skill học thuật/ML do người dùng đề xuất; cài 9 skill K-Dense có nguồn xác thực và đúng phạm vi. Không cài 6 mục Kimi không có nguồn Codex cụ thể hoặc 7 mục K-Dense lệch nhu cầu hiện tại.
- Cách tải toàn repo chậm; chuyển sang Git sparse checkout và xác nhận đủ 9 SKILL.md.

## Session thực thi: 2026-12-07

- Xác nhận plan 7 phase hợp lệ bằng `check-complete.ps1 -Validate`.
- Kiểm tra MySQL theo `.env` tại `127.0.0.1:3307`: không kết nối được; máy không có Docker/MySQL service. Chưa có số liệu bán thật để kết luận nguồn huấn luyện.
- Tạo `backend/src/scripts/forecast-data-audit.ts` để kiểm kê chỉ đọc. `node node_modules/typescript/bin/tsc --noEmit -p backend/tsconfig.json` đạt. Chạy audit đúng cách với `TS_NODE_PROJECT=backend/tsconfig.json` nhưng dừng ở lỗi không kết nối DB.
- Tạo `backend/src/modules/forecasting/backtest.ts` và `backtest.spec.ts`: hai baseline, 8 tuần holdout, WAPE/MAE/bias, kiểm panel đủ ngày. Typecheck đạt; Vitest 3/3 đạt.
- Chưa chạy ML, chưa chọn model, chưa nối API/UI hoặc tính gợi ý nhập vì thiếu lịch sử đã xác minh và calendar ngày mở bán.
- Bổ sung `sales-panel.ts` và 3 kiểm thử snapshot hủy/trả/ngày Việt Nam; sửa backtest để bắt buộc snapshot quá khứ tại từng origin. Typecheck đạt, 7/7 kiểm thử forecasting đạt.
- Chạy lại audit sau khi thêm kết nối fail-fast: thông báo duy nhất `Can't reach database server at 127.0.0.1:3307`.
- Thêm lệnh `npm run forecast:audit --workspace=backend` để chạy audit sau khi backend build. Ghi giao thức cố định và điều kiện không dùng test để chọn ML vào findings.md.
- Thêm hàm `procurement.ts` chuyển số phần dự báo thành nhu cầu nguyên liệu và gợi ý nhập có cảnh báo thiếu công thức, thiếu hàng trước lúc nhà cung cấp giao. Typecheck đạt; tổng 9/9 kiểm thử forecasting đạt trước thay đổi xác thực ngày cuối.

## Dữ liệu demo MySQL theo yêu cầu mới

- Xác nhận không có MySQL, Docker, WSL trên máy. Đang tải ZIP MySQL Community 8.4.13 từ CDN chính thức, đối chiếu MD5 công bố trên trang download.
- Tạo seed dữ liệu mô phỏng 224 ngày/7 món trong database riêng `crispy_bite_forecast_demo`; script chặn database khác và database không trống. Bổ sung audit nhận diện tiền tố synthetic.
- Đã tải và xác minh MySQL 8.4.13 ZIP, khởi tạo server local 127.0.0.1:3307, tạo database demo riêng và chạy thành công 36 migration.
- Seed thành công: 3.344 đơn hoàn tất, 21 đơn hủy, 14 phiếu trả, 224 ngày liên tiếp, 7 món. Audit xác nhận 3.365/3.365 đơn synthetic; `.env` thường không thay đổi.
- `evaluate-forecast-demo.ts` chạy đọc dữ liệu MySQL thật của DB mô phỏng, 20 fold dev + 8 fold test. Baseline 4 tuần được chọn trên development: WAPE test 0,439264; baseline tuần trước WAPE test 0,592742. Đã ra dự báo 7 ngày và gợi ý nguyên liệu demo.
- Chạy lại `scripts/setup-forecast-demo.ps1` đạt, không nhân đôi seed; typecheck, PowerShell parse, plan validator đạt; 10/10 kiểm thử forecasting đạt.

## CI quality gate — 2026-12-07

- Thêm `.github/workflows/ci.yml` chạy trên PR và push: Node/npm theo repo, MySQL 8.4 test service, Prisma generate + guarded migration, typecheck và test hai workspace; quyền GitHub chỉ đọc.
- Frontend typecheck đạt và 92 file / 338 test đạt. Backend migration trên DB test riêng đạt 36/36; smoke suite health + forecasting 4 file / 11 test đạt.
- Lệnh chạy toàn bộ backend suite trên Windows không trả kết quả sau vài phút; đã dừng, chưa khẳng định suite đầy đủ đạt. CI Linux sẽ là kiểm chứng tiếp theo sau khi workflow được push. YAML parse, `git diff --check` đạt.

## PR quy trình chất lượng và audit dev — 2026-12-07

- Tách 13 file quy trình sang worktree `codex/ai-quality-workflow`; commit `8411be0`, push và mở PR #1 vào `pKhanh`. Typecheck/lint hai workspace và `git diff --check` đạt trên worktree riêng.
- GitHub Actions của lần push đầu tiên xanh. Trong lần chạy PR, `browser-e2e` đã xanh; `typecheck-and-test` còn chạy tại thời điểm ghi log này.
- Kiểm tra `.env` trỏ `crispy_bite_dev` ở 127.0.0.1:3307. MySQL portable mở được, nhưng database dev không tồn tại trên instance này; audit dev bị từ chối xác thực. Không ghi số liệu demo thành dữ liệu thật. MySQL đã dừng sạch.
- PR CI run #2 hoàn tất thành công cả `typecheck-and-test` và `browser-e2e`. Đã tạo và đọc lại ruleset `28918956` đang hoạt động cho riêng `pKhanh`: bắt buộc PR và hai check, 0 approval vì repo không có người duyệt độc lập.
- Cập nhật TASKS.md trên PR bằng commit `cb13759`; CI cần chạy lại trên commit này.
- Tải bộ Mendeley version 1 qua public metadata API, xác nhận CC BY 4.0, 962.803 byte và SHA-256. Kiểm kê CSV: 760 dòng/293 cột, 7 mục tiêu số phần, 5 ngày lịch thiếu; chọn đoạn 311 ngày liên tục năm 2015 cho bước chuẩn hóa sau. Không trộn với dữ liệu synthetic hay doanh số thật.
- PR CI sau commit `cb13759` lộ race trong test avatar của màn hình nhân viên: test chờ chuỗi helper có sẵn trước khi xử lý picker xong. Sửa trong worktree bằng cách chờ picker được gọi, rồi xác nhận thông báo lỗi chính xác sau `act`. Test riêng 14/14, typecheck và lint frontend đạt; commit `e3fd6dc` đã push.
- [PR CI run `47783450228`](https://github.com/pKhanh123/Restaurant-Management/actions/runs/47783450228) trên `e3fd6dc` đạt cả `typecheck-and-test` và `browser-e2e`. Dev Container chưa boot vì máy không có Docker. Ruleset `28918956` đã bật cho `pKhanh` với hai check bắt buộc và 0 approval do không có người duyệt độc lập.
- Commit ghi kết quả vào `TASKS.md` là `f52e178`; [PR CI](https://github.com/pKhanh123/Restaurant-Management/actions/runs/47784886589) và [push CI](https://github.com/pKhanh123/Restaurant-Management/actions/runs/47784878281) đều xanh cả hai job. GitHub báo PR #1 ở trạng thái `clean`; mô tả PR đã cập nhật bằng bằng chứng và giới hạn Dev Container.

## Docker và Dev Container — 2026-12-08

- Cài Docker Desktop 4.101.0; bật WSL và VirtualMachinePlatform rồi reboot. WSL launcher có sẵn nhưng thiếu dịch vụ, mọi lệnh WSL treo; cài MSI WSL 2.7.11 x64 từ release chính thức của Microsoft sau khi xác minh SHA-256 và chữ ký. `WslService`, `wsl --version` và distro `docker-desktop` hoạt động; Docker Engine/CLI 29.10.1 kết nối thành công.
- Chạy project Compose riêng `restaurant-management-smoke`: MySQL 8.4 healthy, app Node 24.19.0/npm 11.17.0, workspace mount đúng. Trong container: `npm ci` thành công; Prisma client sinh thành công; 36 migration áp dụng riêng cho database dev và test; `npx playwright install --with-deps chromium` thành công; Chromium headless mở trang thử và trả `container-ready`.
- `npm ci` báo 79 advisory của dependency hiện có (53 moderate, 21 high, 5 critical); chưa tự nâng gói. VS Code Dev Containers extension 0.486.0 đã cài, nhưng workspace ở Restricted Mode; chưa thực hiện **Reopen in Container** qua giao diện vì cần người dùng tin cậy workspace. Project smoke vẫn đang chạy; không sửa dữ liệu bán thật.
- Cập nhật `TASKS.md` trên PR bằng commit `f98b937`; [PR CI](https://github.com/pKhanh123/Restaurant-Management/actions/runs/47965289003) và cả hai push run đều thành công. GitHub báo PR #1 `clean`; mô tả PR đã cập nhật kết quả Compose và giới hạn VS Code Restricted Mode.

## Xác minh VS Code Dev Container — 2026-12-08

- Sau khi người dùng Trust đúng thư mục, chạy **Dev Containers: Reopen in Container** trong VS Code 1.149.0. Cửa sổ hiển thị `workspace [Dev Container: Crispy Bite @ desktop-linux]`; Explorer đọc `/workspace` và extension Prisma xuất hiện. App Node 24.19.0/npm 11.17.0, MySQL 8.4 healthy.
- Lần đầu VS Code tải server Linux 235.108.335 byte từ CDN chính thức; SHA-256 `9d53e72323b76a9212b6bc0fff4eb167a04312eac9889589c7546060b30bcebc` khớp header máy chủ. VS Code đã tạo Compose project `restaurant-management_devcontainer` và mount workspace.
- `postCreateCommand` tự động dừng ở `npm ci` do `EIDLETIMEOUT` với `registry.npmjs.org`, không phải lỗi schema. Chuyển cache npm đã cài thành công ở container smoke sang container mới, chạy `npm ci --offline` đạt 1.296 gói; Prisma generate đạt; 36 migration trên từng database dev/test đạt. Cài Playwright dependencies, chuyển cache Chromium đúng phiên bản từ smoke; `npx playwright install --with-deps chromium` và Chromium headless in `container-ready` đều đạt.
- Docker Desktop dừng giữa hai lượt làm việc; đã khởi động lại và dùng lại cùng volume, không xóa database. VS Code mở lại remote container thành công. Bỏ `npm install --global npm@11.17.0` vì image đã có sẵn npm 11.17.0; thêm volume `/root/.npm` để giữ cache. `docker compose config -q` đạt. Cấu hình mới chờ rebuild để áp dụng cho container hiện tại; CI trên PR cần chạy lại sau commit.
- `npm run typecheck` trong Dev Container đạt cho backend/frontend. Commit cấu hình và tài liệu `f78b405` đã push lên PR #1; [PR CI](https://github.com/pKhanh123/Restaurant-Management/actions/runs/48006603958) đạt cả `typecheck-and-test` và `browser-e2e`. GitHub báo PR `clean`, base `pKhanh`. Mô tả PR đã cập nhật bằng chứng và giới hạn `EIDLETIMEOUT`; container smoke đã dừng, không xóa volume.
- Thêm volume cache Chromium và cho `npm ci` ưu tiên cache; nạp cache npm/Chromium đã kiểm chứng vào hai volume mới. Dùng **Dev Containers: Rebuild Container** trong VS Code; MySQL giữ nguyên, app mới mount đúng cả hai cache. `postCreateCommand` tự hoàn tất mã 0 sau khoảng 4 phút: 1.296 gói npm, Prisma generate, không còn migration chờ trên dev/test, Playwright dependencies và Chromium. Sau rebuild, Chromium headless smoke trả `container-ready`, `npm run typecheck` backend/frontend đạt. Cấu hình cuối cần commit và CI lại.
- Commit cấu hình cuối `b53791f` đã push; PR CI `48010007272` có `browser-e2e` đạt nhưng `typecheck-and-test` lỗi test MySQL do helper tắt khóa ngoại trên một kết nối rồi `TRUNCATE` qua pool khác. Trong worktree PR, sửa helper dùng transaction cố định với `DELETE` trên các bảng test và đặt lại `AUTO_INCREMENT`; test báo cáo 20/20, ba suite từng lỗi 46/46 và typecheck backend đạt. Commit `5bec5e5` đã push; CI mới `48017227402` và full backend suite local đang chạy.
- Chạy audit chỉ đọc trên `crispy_bite_dev` của Dev Container: 0 đơn, 0 dòng món, 0 ngày có đơn hoàn tất và 0 món có bán. Đây là database dev mới, không chứng minh lịch sử ở nguồn khác. Kế hoạch dự báo vẫn chờ dữ liệu bán thật; nguồn Mendeley chỉ dùng đánh giá phương pháp.
- [PR CI `48017227402`](https://github.com/pKhanh123/Restaurant-Management/actions/runs/48017227402) trên `5bec5e5`: `browser-e2e` đạt, `typecheck-and-test` lỗi 27/1.138 test ở 8 suite dùng JWT hoặc actor ID cố định `1/2/3` sau seed. Đã chuyển các suite seed liên quan sang ID thực, bỏ reset `AUTO_INCREMENT` lặp.
- Trong Dev Container trên `crispy_bite_test`: `npm run typecheck:backend` đạt; `npm run test --workspace=backend -- --silent --reporter=dot` đạt 136/136 file và 1.138/1.138 test (887,91 giây); `npm run lint --workspace=backend` 0 lỗi, 1 warning có sẵn ở reservations.service.ts. `git diff --check` sạch. Commit `a8ff1e2` đã push vào PR #1; chờ hai job CI GitHub.

## PR và pipeline dữ liệu ngoài — 2026-12-09

- [PR CI `48214748670`](https://github.com/pKhanh123/Restaurant-Management/actions/runs/48214748670) trên `a8ff1e2` đạt cả hai job. Commit `db2b77b` ghi kết quả vào TASKS.md; [PR CI `48215532762`](https://github.com/pKhanh123/Restaurant-Management/actions/runs/48215532762) cũng đạt cả `typecheck-and-test` và `browser-e2e`. GitHub báo PR #1 `clean`, base `pKhanh`; mô tả PR đã cập nhật. Chưa merge.
- Thêm parser Mendeley và script baseline tái lập trong checkout gốc đang phát triển dự báo. `npm run typecheck:backend`, build, 6/6 test parser/backtest và lệnh `forecast:external:baselines` đều đạt trong Dev Container. CSV hash khớp; 311 ngày/7 món, 32 fold dev + 8 fold test. Baseline 4 tuần được chọn ở dev (WAPE 0,277668) và có WAPE test 0,294654; baseline tuần trước WAPE test 0,335298. Kết quả chỉ là trên dữ liệu ngoài.
- Build image Python ML riêng từ Dockerfile/requirements đã ghim phiên bản; 3/3 kiểm thử checksum, chống đọc tương lai và không dùng test hiệu chỉnh interval đạt. Chạy một ứng viên Random Forest cố định trên cùng 32+8 fold, xuất 5.880 dòng dự báo và JSON summary trong `.local-tools/forecast-results/`. WAPE test ML 0,282196 so với baseline tốt nhất 0,294654; coverage khoảng 80% của ML 0,823980. WAPE development ML 0,296536 kém baseline 4 tuần 0,277668; không quảng bá kết quả ngoài thành hiệu năng Crispy Bite hoặc bật ML cho vận hành.

## Đơn SYN- trong Dev Container — 2026-12-09

- Tạo riêng `crispy_bite_forecast_demo` và cấp user dev quyền đúng DB mới; migration 36/36 đạt. Seed 3.344 đơn hoàn tất, 21 hủy, 14 trả; audit nguồn xác nhận 3.365 đơn đều `SYN-`, 224 ngày/7 món. Seed chạy lại không nhân đôi; `crispy_bite_dev` vẫn 0 đơn.
- Chạy baseline và gợi ý nhập từ DB demo. Thêm export snapshot tại 28 origin, mở rộng runner Python để huấn luyện trên lịch sử as-of từng origin và test chống rò rỉ; 5/5 test Python, 12/12 test forecasting TS, typecheck/build backend đạt.
- ML trên đơn SYN-: WAPE test 0,424502 so với baseline tốt nhất 0,439264; coverage 80% 0,808673 trên 392 quan sát mô phỏng. Chọn ML cho demo, xuất 49 dự báo 2026-12-01..07 và 7 gợi ý nguyên liệu đọc-only. `scripts/run-forecast-devcontainer-demo.ps1` chạy một lệnh thành công khi chạy lại; output trong `.local-tools/forecast-results/`. Đây là phát lại lịch sử mô phỏng, chưa có API/UI hoặc xác minh doanh số thật.
