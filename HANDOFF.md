# Bàn giao công việc dự báo

Cập nhật: 2026-12-09. Đọc [TASKS.md](TASKS.md) để xem trạng thái chung, [kế hoạch 7 giai đoạn](.planning/2026-12-07-restaurant-demand-forecast/task_plan.md), [phát hiện và quyết định](.planning/2026-12-07-restaurant-demand-forecast/findings.md), [nhật ký](.planning/2026-12-07-restaurant-demand-forecast/progress.md), rồi [README.md](README.md) mục 10–12 để chạy lại.

## Trạng thái Git

- PR #1 `codex/ai-quality-workflow` → `pKhanh` chứa Dev Container, CI, hướng dẫn agent; CI đã xanh ở commit `db2b77b`, PR chưa merge.
- Nhánh `codex/forecast-demo-and-notes` kế thừa PR #1 và chứa mã thí nghiệm, plan, ghi chú này. Không coi nhánh đã được merge vào `pKhanh`.
- Nhánh `pKhanh` chưa có tính năng dự báo trong API hoặc giao diện. Khi làm tiếp, mở PR cho phần dự báo và theo dõi hai job CI.

## Đã làm

- Tạo MySQL riêng `crispy_bite_forecast_demo`, áp dụng 36 migration, sinh 3.344 đơn hoàn tất, 21 đơn hủy và 14 dòng trả có mã `SYN-`. Có 224 ngày/7 món; `crispy_bite_dev` vẫn 0 đơn. Đây là **dữ liệu mô phỏng**.
- Backtest dự báo 7 ngày tại 20 mốc development và 8 mốc test, so sánh cùng món/ngày/mốc. Random Forest WAPE test `0,424502`; baseline 4 tuần `0,439264`. Khoảng 80% của ML phủ `0,808673` trên test mô phỏng.
- Xuất 49 dự báo ngày-món cho 2026-12-01 tới 2026-12-07 và 7 gợi ý nguyên liệu. Đây là **kịch bản phát lại**, không phải 7 ngày tới. Gợi ý không tạo phiếu nhập hay sửa tồn kho.
- Thử nghiệm ngoài trên Mendeley version 1 được khóa SHA-256: ML WAPE test `0,282196`, baseline 4 tuần `0,294654`. Không dùng số liệu đó như doanh số Crispy Bite.
- Backend typecheck/build, 12 test TypeScript cho forecasting và 5 test Python đã đạt; typecheck cả hai workspace đạt. Lint cả hai workspace có 0 lỗi và các cảnh báo cũ. Test frontend local qua 337/338; một test PDF khác cách tách dấu tiếng Việt sau khi cài thư viện Chromium trong Dev Container. CI của nhánh dự báo cần chạy lại sau khi push.

## Lấy và chạy trên máy khác

```powershell
git clone https://github.com/pKhanh123/Restaurant-Management.git
cd Restaurant-Management
git fetch origin
git switch --track origin/codex/forecast-demo-and-notes
```

Mở repository bằng VS Code **Dev Containers: Reopen in Container**. Sau khi MySQL healthy, chạy từ PowerShell trên máy host:

```powershell
./scripts/run-forecast-devcontainer-demo.ps1
```

Lệnh sẽ tạo lại database demo và kết quả dưới `.local-tools/forecast-results/`. Thư mục `.local-tools/`, database MySQL, CSV Mendeley tải về, `.env` và token **không được đưa lên GitHub**. Script seed chạy lại không nhân đôi đơn. Muốn tái lập thí nghiệm Mendeley, xem README mục 11 và tải đúng bản CSV có checksum đã ghi.

## Việc tiếp theo

1. Chốt nhãn bán ròng từ đơn thật theo hủy đơn, hủy món và trả hàng; xác định ngày mở bán và lịch hiệu lực công thức món.
2. Khi có dữ liệu bán thật, chạy lại kiểm kê/backtest 8 tuần cuối và chỉ chọn ML nếu vượt baseline tốt nhất trên test của chính nhà hàng.
3. Hoàn thiện tính nhu cầu theo lead time, hàng đang về và công thức hiện hành; sau đó thêm API admin, giao diện báo cáo và kiểm thử E2E.
4. Viết phần chứng minh đồ án, ảnh/video demo và đánh giá sai số nguyên liệu riêng trên dữ liệu có công thức/tồn kho.
