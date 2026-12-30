# CRISPY BITE - Fast Food Management & Ordering System

> **He Thong Da Nen Tang Dat Mon & Quan Ly Nha Hang Fast Food (Full-Stack QSR)**  
> Kien truc: Client-Server thoi gian thuc voi React Native (Expo SDK 54) + Node.js (Express + Prisma + MySQL + Socket.io).

**Dành cho người và AI agent:** [Hướng dẫn làm việc](AGENTS.md) · [Kiến trúc](ARCHITECTURE.md) · [Nhiệm vụ và bằng chứng](TASKS.md) · [Bàn giao sang máy khác](HANDOFF.md)

## Bổ sung khoảng 100 dữ liệu mẫu mỗi nhóm

Bộ lịch sử báo cáo đồ án: xem [hướng dẫn và định nghĩa số liệu](.planning/2026-12-30-operational-sample-data/report-demo-guide.md). Có 90 ngày ngẫu nhiên tái lập, không phải dữ liệu thật.

Sao lưu DB local trước, rồi chạy từ thư mục gốc bằng PowerShell:

```powershell
$env:NODE_ENV = 'development'
npm run samples:seed --workspace=backend -- --count=100
```

Generator chỉ chấp nhận MySQL local `crispy_bite_dev` hoặc database test riêng, giới hạn 1–200 mẫu/nhóm. Khác với seed demo cũ, lệnh này bổ sung các bản ghi `SYN-OPS-*`, giữ dữ liệu, mật khẩu và quyền tài khoản có sẵn; chạy lại cùng count không sinh trùng hoặc sửa mẫu đã hoàn thành. Tài khoản nhân viên mẫu mới được khóa, không dùng để đăng nhập. Tăng count tạo thêm nhóm nhân viên/bảng lương riêng, giữ bảng lương đã chốt.

Mẫu bao gồm khách, món/BOM/nguyên liệu, bảng giá nhóm, NCC/đối tác giao, bàn, voucher, đặt bàn/cọc, nhập/trả NCC, bán/thu/trả khách, kiểm kho/hao hụt, lịch/chấm công/lương/hoa hồng và ca thu ngân. Chứng từ hoàn tất đi qua dịch vụ nghiệp vụ để có kho, thu/chi và nhật ký liên kết. Có thêm tối đa 10 đơn đang hoạt động để thử POS/Bếp. Lương/hoa hồng có 100 dòng nghiệp vụ; không tạo 100 cấu hình chung.

Sổ quỹ được khởi tạo nếu chưa kích hoạt, giữ số dư đầu kỳ tài khoản cũ và thêm quỹ mô phỏng `SYN-OPS` riêng. Đây là **dữ liệu giả**, không phải doanh số hay tiền thực; không dùng sai số dự báo trên bộ này làm đánh giá vận hành. Nguồn kế hoạch mua vẫn cần Admin xác nhận. Xem [kế hoạch và kiểm chứng](.planning/2026-12-30-operational-sample-data/task_plan.md).

---

## 1. Tong Quan Cong Nghe (Tech Stack)

- **Frontend**: React Native (Expo SDK 54), TypeScript, React Navigation, Axios, Socket.io Client.
- **Backend**: Node.js, Express, TypeScript, Prisma ORM, Socket.io, JSON Web Token (JWT).
- **Database**: MySQL 8.4 (chia tach ro rang giua `crispy_bite_dev` va `crispy_bite_test`).
- **Real-time Engine**: Socket.io Rooms (`restaurant:kds`) dong bo tuc thi giua POS quầy va KDS bếp.
- **Testing**: Vitest, Supertest, Jest, React Native Testing Library, Playwright.

---

## 2. Yeu Cau Moi Truong (Prerequisites)

He thong khoa chat phien ban moi truong de dam bao tinh nhat quan tren moi may phat trien:
- **Node.js**: `v24.19.0` (xem `.nvmrc`)
- **npm**: `11.17.0` (xem `package.json` engines va `.npmrc`)
- **MySQL Server**: `8.4` (hoac Docker Desktop)

---

## 3. Cau Truc Monorepo Workspaces

```text
WebAppQuanLyNhaHang/
├── backend/                  # REST API server, Prisma models, Socket gateway
│   ├── prisma/               # schema.prisma, migrations, seed script
│   └── src/                  # Controllers, services, routes, middlewares
├── frontend/                 # React Native / Expo application
│   └── src/                  # POS screen, KDS screen, Admin dashboard
├── docs/                     # Tai lieu dac ta kien truc & hop dong ky thuat
├── .gitignore                # Loai bo secrets, dependencies va cache
├── .nvmrc                    # Khoa version Node 24.19.0
├── .npmrc                    # engine-strict=true
└── package.json              # Workspaces root
```

---

## 4. Huong Dan Cai Dat & Chay Local (Getting Started)

### Buoc 1: Cau hinh Database MySQL (Native hoac Docker)
- Copy file `.env.example` thanh `.env` va dien thong tin ket noi MySQL.
- Tao 2 database `crispy_bite_dev` va `crispy_bite_test`.
- Chay script kiem tra ket noi database:
```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify-database.ps1
```
*(Neu dung Docker Desktop, chay `docker compose up -d`)*

### Buoc 2: Cai dat dependencies
```bash
npm install
```

### Buoc 3: Khoi chay Backend
```bash
npm run dev:backend
```

### Buoc 4: Khoi chay Frontend
```bash
npm run dev:frontend
```

---

### Buoc 5: Dat lai du lieu mau ban dau (Reset Database)
Khi can reset database ve trang thai seed chuan:
```bash
npm run db:reset
```

---

## 5. Tài khoản đăng nhập mẫu

Trước khi seed hoặc reset `crispy_bite_dev`, đặt `SEED_CASHIER_PASSWORD`, `SEED_KITCHEN_PASSWORD` và `SEED_ADMIN_PASSWORD` trong `.env`. Mỗi mật khẩu phải khác nhau, có ít nhất 12 ký tự và tối đa 72 byte. Dùng mật khẩu tương ứng với tài khoản `cashier`, `kitchen` hoặc `admin` để đăng nhập. Seed tạo tài khoản còn thiếu và giữ mật khẩu, vai trò của các tài khoản đã có.

Chạy seed kiểm thử với `NODE_ENV=test` và `TEST_DATABASE_URL` trỏ tới database kiểm thử riêng. Khi chuẩn bị dữ liệu giao dịch mẫu cho Playwright, thêm `--with-demo-transactions` vào lệnh `node backend/dist/prisma/seed.js`. Seed dữ liệu mẫu bị chặn khi `NODE_ENV=production`.

---

## 6. Kich Ban Demo Hai Thiet Bi Real-Time (Two-Device Live Demo)

Nhập địa chỉ máy chủ trong cấu hình kết nối. Để hiện danh sách địa chỉ LAN tự động khi thiết lập cục bộ, đặt `ENABLE_LOCAL_NETWORK_DISCOVERY=true` cùng `NODE_ENV=development` trên backend.

1. **Cua so 1 (Thu ngan POS)**:
   - Mo trinh duyet o che do Desktop (hoac Tablet), dang nhap tai khoan `cashier`.
   - Vao tab **POS**, chon mon **Combo Ga Gion**, chon Size L va Vi Cay (bat buoc).
   - Bam **Tao don hang**, chon hinh thuc **Tai ban (Dine-in)** va chon **Ban 01**.
   - Don hang duoc tao va hien thi **Hoa don dien tu**.

2. **Cua so 2 (Nha bep KDS)**:
   - Mo trinh duyet song song (tab an danh hoac thiet bi khac), dang nhap tai khoan `kitchen`.
   - Giao dien KDS tu dong nhan don hang moi tu Bàn 01 qua **WebSocket real-time** ma khong can tai lai trang.
   - Thoi gian cho chuyen tu Xanh sang Vang va Do theo thoi gian chuan bi thuc te.
   - Nhan vien bep bam **Che bien (PREPARING)** $\rightarrow$ **San sang (READY)**.
   - Trạng thai tuc thi duoc dong bo nguoc ve POS va Live Tracker cua khach tai ban.

3. **Quan ly Menu & Bao cao (Admin)**:
   - Dang nhap `admin` $\rightarrow$ vao **Quan ly Menu** de bat/tat trang thai het mon (86'd).
   - Vao **Bao cao Doanh thu** de xem doanh thu thuan, bieu do don hang, SOS va xuat hoa don PDF.

---

## 7. Chay Kiem Thu Tu Dong (Automated Test Suites)

```bash
# 1. Chay toan bo Unit & Integration tests
npm run test

# 2. Kiem tra tinh hop le TypeScript (0 loi)
npm run typecheck

# 3. Kiem tra quy chuan Expo SDK 54 (18/18 checks pass)
npm run doctor

# 4. Kiem tra tieu chuan lint ESLint
npm run lint

# 5. Chay kiem thu E2E Playwright tren ca Desktop va Mobile Viewport
# Can server va database cach ly; xem vi du E2E o muc 10.

# 6. Kiem tra chat luong tong hop truoc khi release
npm run check:all
```

---

## 8. Quy Chuan Git & Commit
Du an ap dung **Conventional Commits** voi noi dung mo ta bang **tieng Viet khong dau** de dam bao nhat quan va chuyen nghiep:
- `feat(scope): ...` (Tinh nang moi)
- `fix(scope): ...` (Sua loi)
- `test(scope): ...` (Kiem thu)
- `refactor(scope): ...` (Tai cau truc ma nguon)
- `docs(scope): ...` (Tai lieu, ke hoach)
- `chore(scope): ...` (Cau hinh, toolchain, moi truong)

## 9. Quy uoc giao dien Crispy Bite

- Theme mac dinh: Login/khach, thu ngan (POS) va quan tri dung light; vai tro bep (`KITCHEN`) dung dark. Lua chon thu cong duoc luu rieng theo vai tro va khoi phuc khi tai lai. Tab bep trong tai khoan admin van theo theme cua admin.
- Layout: mobile duoi 768px dung navigation duoi; tablet 768–1199px dung navigation tren; desktop tu 1200px dung thanh dieu huong ben trai. POS co gio hang ben phai tu 900px; KDS tablet cuon ngang ba lane, mobile loc theo trang thai. Viewport QA: Login 390×844/1440×900; POS 1024×768/1440×900; KDS ca ba; QR 390×844; Admin 1440×900.
- Font Barlow Condensed dung cho wordmark, ma don, so ban va tieu de; Inter dung cho noi dung va thao tac. Font duoc bundle qua Expo. Ung dung cho tai font xong, hoac hien thi bang font he thong neu tai font loi; E2E co kiem tra dang nhap khi chan request font.
- `frontend/src/ui` chi chua trinh bay va hanh vi giao dien dung chung. Du lieu, business state, API/socket va callback nghiep vu o feature/context. Giu nguyen `testID` khi thay bo cuc. Mau/radius/typography lay tu token, nhan dung sentence case, thao tac toi thieu 44px (POS/KDS chinh 52px).
- KDS hien thi trang thai **dong bo ticket qua REST**; context hien tai chua cung cap trang thai ket noi socket. Bieu tuong QR chuyen khoan chi la minh hoa; khach can lien he nhan vien de xac nhan thong tin thanh toan. API chua tra ten snapshot mon thi giao dien hien `Món #id` thay cho dong trong. Bao cao chi truc quan hoa tong hop ngay va xep hang mon vi API chua co chuoi thoi gian.

Khi chay unit/integration tu mot launcher co nap `.env`, phai gan ro `NODE_ENV=test` **truoc khi khoi dong Vitest**. Xac minh `TEST_DATABASE_URL` tro den database ket thuc bang `_test`, khac database phat trien; cac test co thao tac reset du lieu. E2E can build moi ca frontend/backend va dung server rieng tro den database `_test`. Khong tai su dung cong dang phuc vu du lieu phat trien. E2E server can `NODE_ENV=production` de phuc vu `frontend/dist`; gan ca `DATABASE_URL` va `TEST_DATABASE_URL` ve database `_test` da xac minh truoc khi khoi dong.

## 10. Quy trình kiểm soát chất lượng cho AI agent

Đọc [AGENTS.md](AGENTS.md) trước khi giao việc cho agent; [ARCHITECTURE.md](ARCHITECTURE.md) chỉ ranh giới code và dữ liệu, [TASKS.md](TASKS.md) ghi tiến độ và bằng chứng. Với việc song song, tạo worktree mới bằng PowerShell `./scripts/new-agent-worktree.ps1 -Name ten-viec`; nhánh sẽ là `codex/ten-viec` và lấy từ commit `HEAD`. Commit hoặc chuyển thay đổi cần thiết trước khi bắt đầu vì file chưa commit không tự sang worktree mới.

Mở thư mục này bằng **Dev Containers: Reopen in Container** để dùng Node 24.19.0, npm 11.17.0 và MySQL 8.4. Lần mở đầu sẽ cài dependency, migrate database dev/test và cài Chromium cho Playwright. Việc seed dữ liệu mẫu là bước chủ động sau khi container sẵn sàng: `node backend/dist/prisma/seed.js` cho database dev. Không seed vào database chứa dữ liệu thật.

Lần tạo đầu cần tải dependency và Chromium từ Internet. Cache npm và Chromium nằm trong các volume riêng để các lần rebuild sau dùng lại. Nếu npm registry bị timeout trong lúc thiết lập, dùng **Dev Containers: Rebuild Container** khi mạng ổn định; giữ nguyên volume MySQL để bảo toàn dữ liệu dev/test.

Chạy kiểm tra tại root:

```bash
npm run typecheck
npm run lint
npm run test
git diff --check
git diff --stat
git status --short
```

E2E thay đổi dữ liệu, chỉ chạy trên một instance MySQL **riêng**, bind loopback, với schema Crispy Bite kết thúc bằng `_test` đã migrate và có sẵn dữ liệu mẫu dùng một lần. Không dùng lại API ở cổng 4000, web ở cổng 8081, hoặc MySQL đang phục vụ ứng dụng ở cổng 3306/3307. Playwright tự bật API thử nghiệm và từ chối cổng đã có máy chủ. Ví dụ Bash sau khi đã cấu hình biến `TEST_DATABASE_URL` cho instance MySQL thử nghiệm cổng 51963:

```bash
npm run build && \
  PLAYWRIGHT_BASE_URL=http://127.0.0.1:51964 DATABASE_URL="$TEST_DATABASE_URL" npm run test:e2e
```


Playwright trong CI chia thành hai lượt trên **hai instance MySQL tạm độc lập**: `standard` chạy bộ thường, `extended` chạy sáu kịch bản trên cả hai kích thước (12 ca): trạng thái đơn, hủy một phần và giao ca, tải báo cáo/Nhật ký, đồng bộ bàn-bếp, Layout A và dự báo mô phỏng. Kịch bản báo cáo tự tạo chứng từ thử; kịch bản dự báo đọc schema mô phỏng riêng, không trộn vào dữ liệu đơn hàng. Các biến opt-in cũ dùng cho kiểm thử nội bộ vẫn được hỗ trợ.

Muốn chạy lượt mở rộng local, chuẩn bị `crispy_bite_browser_extended_test` với migration và seed mẫu chuẩn; trên **cùng instance MySQL thử nghiệm**, chuẩn bị schema **riêng** `crispy_bite_forecast_demo` với migration và fixture `seed-forecast-demo.js` (seed vào schema trống, không dùng seed menu chuẩn ở schema này). Đặt `TEST_DATABASE_URL` trỏ schema mở rộng, `FORECAST_DEMO_DATABASE_URL` trỏ schema mô phỏng, rồi chạy:

```bash
PLAYWRIGHT_COVERAGE=extended PLAYWRIGHT_BASE_URL=http://127.0.0.1:51964 \
  DATABASE_URL="$TEST_DATABASE_URL" npm run test:e2e
```

Từ PowerShell, với hai URL thử nghiệm đã cấu hình trong shell:

```powershell
$env:PLAYWRIGHT_COVERAGE = 'extended'
$env:PLAYWRIGHT_BASE_URL = 'http://127.0.0.1:51964'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npm run test:e2e
```

Lượt mở rộng xác nhận đúng schema, cổng và dữ liệu fixture trước khi mở browser; thiếu hoặc trỏ nhầm sẽ báo lỗi, không lặng lẽ bỏ qua.

`.github/workflows/ci.yml` chạy typecheck, lint, unit/integration và Playwright trên database CI riêng khi push hoặc mở PR. Playwright lưu screenshot/trace khi thất bại; workflow tải bằng chứng lỗi lên GitHub Actions. Mỗi PR dùng [.github/pull_request_template.md](.github/pull_request_template.md) để người duyệt xem mục tiêu, test, diff và rủi ro. Chỉ coi CI là đã xác nhận sau khi workflow trên GitHub chạy xanh; việc bắt buộc phê duyệt PR và chặn force push cần [cấu hình ruleset cho nhánh trên GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets).

## 11. Tái lập đánh giá dự báo trên dữ liệu ngoài

Tải `data_preprocessed.csv` của Fabian Taigel từ [Restaurant Sales Data with Features, version 1](https://data.mendeley.com/datasets/xv5kp6mxv7/1) (DOI `10.17632/xv5kp6mxv7.1`, CC BY 4.0). Bản phân tích này chọn lại khoảng ngày và 7 cột mục tiêu; dữ liệu gốc không bị sửa. Giữ file ngoài Git, ví dụ `.local-tools/datasets/mendeley-restaurant-sales-v1/data_preprocessed.csv`. Script bắt buộc SHA-256 `eb7d66f029043e000016015666410ab0b6921d268b20c290a01b1c8949673e8b` để không âm thầm đổi phiên bản dữ liệu.

Trong Dev Container, chạy từ root:

```bash
npm run forecast:external:baselines --workspace=backend -- /workspace/.local-tools/datasets/mendeley-restaurant-sales-v1/data_preprocessed.csv
```

Script chỉ lấy `DEMAND_DATE` và 7 cột số phần, chọn 311 ngày liên tục từ 2015-01-01 tới 2015-11-07, khóa 56 ngày cuối làm test. Mỗi origin cách 7 ngày dự báo đủ 7 ngày; hai baseline dùng cùng món, ngày và origin. Báo cáo gồm WAPE, MAE theo món và horizon, tổng dự báo thiếu/thừa. Chọn baseline từ development; test chỉ dùng để báo cáo và so sánh với ứng viên ML đã khóa. Đây là doanh số của một nhà hàng ở Stuttgart, không phải Crispy Bite; CSV không có công thức hoặc tồn kho của dự án. Kết quả này không chứng minh hiệu quả gợi ý nhập hàng hay độ chính xác trên doanh số thật.

Thí nghiệm ML dùng image Python riêng, ghim digest image và phiên bản scikit-learn cùng các dependency. Từ PowerShell trên máy có Docker, chạy:

```powershell
docker build -t crispy-bite-forecast-ml:local -f backend/forecast-ml/Dockerfile backend/forecast-ml
$dataRoot = (Resolve-Path '.local-tools').Path
docker run --rm --mount "type=bind,source=$dataRoot,target=/data" crispy-bite-forecast-ml:local /data/datasets/mendeley-restaurant-sales-v1/data_preprocessed.csv --predictions-out /data/forecast-results/mendeley-ml-v1-predictions.csv
```

`docker build` cũng chạy năm test về checksum, nhãn dữ liệu mô phỏng, chống rò rỉ thời gian và hiệu chỉnh khoảng từ development. Không commit file CSV nguồn hay kết quả trong `.local-tools/`.

Script huấn luyện lại một Random Forest cố định tại từng origin, chỉ dùng thứ trong tuần, chỉ số ngày, món và lượng bán cùng thứ tuần trước. CSV dự báo từng fold được ghi dưới `.local-tools/forecast-results/` (Git bỏ qua). Khoảng 80% được hiệu chỉnh từ sai số development ngoài mẫu theo món và horizon, rồi đo coverage trên test. Lần chạy này: WAPE test ML 0,28220, baseline 4 tuần 0,29465; coverage ML 82,4%. WAPE development ML 0,29654 cao hơn baseline 4 tuần 0,27767. Vì đây là dữ liệu ngoài, kết quả không kích hoạt ML trong luồng gợi ý nhập của Crispy Bite; cần dữ liệu bán thật và đánh giá riêng trước khi quyết định vận hành.

## 12. Chạy đơn bán mô phỏng và gợi ý nhập bằng ML

Sau khi mở Dev Container và MySQL healthy, chạy một lệnh từ PowerShell trên máy host:

```powershell
./scripts/run-forecast-devcontainer-demo.ps1
```

Script tạo riêng database `crispy_bite_forecast_demo`, áp dụng migration, sinh đơn `SYN-` nếu database còn trống, audit nguồn, chạy hai baseline và Random Forest trên cùng 20 fold development + 8 fold test, rồi quy đổi 49 dự báo món/ngày ra gợi ý nhập từ công thức và tồn kho mô phỏng. Chạy lại không nhân đôi đơn. Kết quả nằm trong `.local-tools/forecast-results/`, gồm `synthetic-docker-ml-summary.json`, `synthetic-docker-ml-predictions.csv` và `synthetic-docker-ml-procurement.json`.

Dataset cố định 224 ngày từ 2026-04-21 đến 2026-11-30; dự báo 2026-12-01 đến 2026-12-07 là **kịch bản phát lại**, không phải 7 ngày sắp tới ở thời điểm hiện tại. Lần chạy đã kiểm chứng có 3.344 đơn hoàn tất, 21 đơn hủy và 14 dòng trả; ML WAPE test 0,42450 so với baseline 4 tuần 0,43926 trên **dữ liệu do script tạo**. API/UI demo đã có, tách khỏi kế hoạch mua vận hành. Không dùng các chỉ số này để tuyên bố hiệu quả trên doanh số thật.

## 13. Luồng vận hành và quản trị tài khoản

- Nguyên liệu được xuất một lần khi thu trước hoặc khi Bếp bấm bắt đầu làm. Thu sau chế biến không xuất kho lại. Chạy migration và tạo Prisma Client tương ứng trước khi chạy backend mới.
- Admin có thể hủy đơn chưa thu ở Hóa đơn cho mọi hình thức phục vụ. Với món đã làm, xác nhận nhập lại/hao hụt cho toàn đơn hoặc theo từng dòng. Chỉ nhập lại phần thực sự còn dùng được.
- Với đơn đã thu nhưng chưa phục vụ xong, mở Hóa đơn → **Dừng phục vụ và hoàn tiền**, chọn tình trạng món, phương thức/quỹ hoàn và lý do. Luồng hoàn toàn bộ gồm phí giao, bắt buộc chứng từ thu đã đối soát và Sổ quỹ đã kích hoạt; gửi lại cùng yêu cầu không chi lần hai. Các chứng từ gốc vẫn được giữ.
- Nhân viên → **Tài khoản đăng nhập** cho Admin cấp tài khoản, đổi quyền và đặt lại mật khẩu. Liên kết tài khoản mới với hồ sơ nhân viên bằng chức năng liên kết hiện có. Biểu tượng chìa khóa trên thanh chung cho phép tự đổi mật khẩu; sau đổi phải đăng nhập lại. Mật khẩu mới ít nhất 12 ký tự, tối đa 72 byte UTF-8; không ghi mật khẩu trong nhật ký.
- Báo cáo XLSX và bảng giá CSV có lưu/chia sẻ tệp trên Expo native. Báo cáo native xuất PDF trang đang xem, kèm summary và mốc dữ liệu. Cần kiểm chứng trên thiết bị đích khi phát hành; kiểm thử bằng mock native không thay thế nghiệm thu thiết bị.

## 14. Kế hoạch mua từ dữ liệu vận hành

Trong Báo cáo → Dự báo 7 ngày → **Xem kế hoạch mua**, chọn **Xác nhận nguồn lập kế hoạch**. Đối chiếu phạm vi món, 28 ngày lịch sử đã chốt, 7 ngày kế hoạch, thời gian giao theo nguyên liệu và các dòng đặt mua có ETA/lượng đã nhận. Xác nhận danh sách rỗng chỉ khi thực tế không có hàng đang về; phiếu nhập nháp không được coi là hàng đã đặt.

Hệ thống lấy bán ròng từ đơn hoàn tất và trả hàng có hiệu lực tại mốc dữ liệu, bỏ mã `SYN-`, tính baseline trung bình cùng thứ bốn tuần rồi quy đổi BOM/yield với tồn hiện hành. Ngày đóng cửa, ngày thiếu xác minh và ngày bán 0 được phân biệt; không đủ ngày so sánh thì không đoán thành 0. Snapshot nguồn có revision chống ghi đè và nhật ký người xác nhận; sang ngày mới hoặc phát sinh nhập hàng phải đối chiếu lại. Đây là kết nối nguồn được quản lý xác nhận thủ công, không phải tích hợp tự động tới nhà cung cấp.

`GET/PUT /api/forecasting/planning-sources` và `GET /api/forecasting/procurement-preview` chỉ dành cho Admin. Kế hoạch chỉ đọc, không lập phiếu nhập hay thay đổi tồn. Kết quả có mã baseline, mốc lịch sử và thời điểm xác nhận; chưa xác nhận độ chính xác trên doanh số thật, không tự chuyển sang ML demo.
