# Bộ dữ liệu báo cáo cho đồ án

## Phạm vi

- Hoàn toàn **mô phỏng**, có nhãn `SYN-RPT`, không phải doanh số/tiền/khách thật. Giữ bộ `SYN-OPS` cũ.
- 90 ngày từ **01/10/2026 đến 29/12/2026**, random seed **20261230**. Ngày/giờ, món, số phần, loại đơn, phương thức, thời gian bếp, trả/hủy khác nhau; cuối tuần có lượng đơn cao hơn. Chạy cùng cấu hình tái lập cùng kế hoạch.
- Rehearsal đã tạo 890 hóa đơn, 143 phiếu trả, 1.168 phiếu quỹ, 1.957 biến động kho, 90 ca két. Gồm 12 món/BOM/nguyên liệu riêng, 20 khách giả, nhập hàng mỗi tuần, hao hụt, voucher 5%, giao hàng, trả sau, cọc đặt bàn/áp cọc, hủy chưa thu và hoàn đơn chưa phục vụ. Có đơn tạo trước nửa đêm, thanh toán ngày sau và phiếu trả khác ngày bán để thử ranh giới ngày.
- Không tạo tài khoản đăng nhập mới hoặc đổi mật khẩu/quyền. Dùng quỹ tiền mặt/ngân hàng/ví `SYN-RPT` riêng, số dư đầu kỳ mô phỏng, không đặt mặc định.
- Kỳ 90 ngày là kỳ tạo hóa đơn; chứng từ phụ trợ như cọc đặt trước hoặc số dư đầu kỳ có thể sớm hơn kỳ bán, và khoản thu/hoàn khác ngày nằm ở ngày thực tế của nó. Không ép mọi ngày thành ngày tạo đơn.

## Định nghĩa số liệu

| Chỉ tiêu | Nguồn / thời điểm |
|---|---|
| Giá trị hóa đơn đã thanh toán | `Order.finalAmount`, theo `paidAt`; gồm VAT/phí giao, giữ nguyên giá trị hóa đơn gốc sau trả |
| Giá trị trả hàng | Phiếu trả hoàn tất, `totalRefundDue` theo `returnedAt` |
| Giá trị hóa đơn thuần | Giá trị hóa đơn đã thanh toán − giá trị trả hàng trong ngày; có thể âm vào ngày chỉ trả hàng |
| Tiền thu/chi | Chứng từ tiền thành công, ngày xác nhận/hoàn tiền; không coi cọc đã áp vào hóa đơn là tiền thu thêm và không đếm trùng phiếu quỹ liên kết |
| Giá vốn bán ròng | Giá trị xuất `AUTO_DEDUCT` − `SALES_RETURN` − `VOID_RESTORE`, theo ngày giao dịch kho |
| Chênh lệch ước tính | Giá trị hóa đơn thuần − giá vốn bán ròng − hao hụt ghi nhận trong ngày |
| Vận hành | Số đơn và tiến độ theo ngày tạo đơn; món đã phục vụ theo `completedAt` |
| Top món Dashboard | Số phần/tiền hàng gốc trên hóa đơn đã thu, chưa trừ trả hàng; không phải bảng bán ròng |

Toàn bộ ngày dùng `Asia/Ho_Chi_Minh`, khoảng `[00:00, 00:00 ngày sau)`. Bán hàng và Thu chi có thể khác nhau do cọc, trả sau, hoàn khác ngày và nhập hàng. Chênh lệch là chỉ báo vận hành, **không phải lợi nhuận kế toán**; chưa trừ đầy đủ lương/thuê/chi phí khác và chưa loại VAT như báo cáo kế toán.

## Các lỗi đã sửa

1. Dashboard trước đây dùng toàn bộ hóa đơn gốc để tính chênh lệch ngay cả khi có phiếu trả. Nay có `salesReturnValue`, `netRevenue`, UI/PDF hiển thị riêng và công thức dùng giá trị thuần.
2. Dashboard trước đây bỏ sót đảo giá vốn từ `SALES_RETURN`; nay giảm đúng lượng/cost hoàn ghi trong ledger.
3. Hàng hóa và Tổng hợp trước đây bỏ `VOID_RESTORE` khi tính giá vốn ròng; nay thống nhất với Dashboard. Không đổi giá trị xuất/nhập gốc hoặc đoán lại BOM lịch sử.
4. Thu chi có thể bỏ phiếu chi thủ công/báo chưa đối soát sai sau khi chuyển ngày nhiều lần trong bộ lịch sử nhiều nguồn. Đã có regression tái hiện và cố định kế hoạch truy vấn riêng cho Cashflow; giữ số liệu nguồn, không đổi thiết lập MySQL toàn cục. ID/facet được chuẩn hóa trước khi trả JSON.

## Tái lập trên máy khác

Backup DB trước; lệnh chỉ chấp nhận MySQL local `crispy_bite_dev` hoặc DB test qua guard. Không dùng production và không chạy seed cũ có dọn ledger.

```powershell
$env:NODE_ENV = 'development'
npm run samples:reports --workspace=backend -- --days=90 --end-date=2026-12-29 --seed=20261230
npm run samples:reports:audit --workspace=backend -- --output=../.local-tools/consistency-test/report-dataset
```

Lần sau chạy lại cùng cấu hình trả `replay: true`, không ghi thêm. Cấu hình khác trên cùng bộ dữ liệu bị chặn; không âm thầm đổi ngày của các mẫu đã dùng. Không chạy đồng thời với người dùng đang sửa dữ liệu mẫu. API nghiệp vụ/backdate không bị nới lỏng; chỉ generator fixture được retime đồ thị chứng từ mới của riêng nó. Nhật ký sinh bộ dữ liệu lưu thời điểm chạy thật, seed và cấu hình.

Sổ quỹ mẫu cần mốc kích hoạt trước ngày bắt đầu bộ lịch sử. Generator chỉ lùi metadata kích hoạt trong DB local/test, lưu mốc cũ trong audit, giữ nguyên số dư/tài khoản/chứng từ có sẵn. Backup có ACL riêng nằm ngoài Git. Không reset/truncate dev.

## File dữ liệu

Audit tạo `manifest.json`, `daily-summary.csv` và **`SYN-RPT-dataset.xlsx`** trong thư mục output. Excel gồm Hướng dẫn, Tổng hợp ngày, Hóa đơn, Chi tiết món, Trả hàng, Sổ quỹ và Biến động kho. Chỉ chọn cột của mẫu SYN-RPT; không xuất token đặt bàn, hash mật khẩu, cấu hình `.env`, thông tin tài khoản đăng nhập hoặc SQL toàn DB.

Trong ứng dụng: Báo cáo → Bán hàng chọn ngày lịch sử; Cuối ngày có Bán hàng/Thu chi/Hàng hóa/Hủy món/Tổng hợp; có thể tải XLSX theo ngày và lọc giờ/chứng từ. File Excel bộ mẫu giúp tạo pivot/biểu đồ nhiều ngày cho bài trình bày.

## Kiểm chứng

- Integration seed nhỏ kiểm liên kết, bảo toàn bản ghi gốc, ledger tồn, các ca két, đối chiếu Dashboard/Tổng hợp và replay. Unit plan kiểm random tái lập, ngày Việt Nam và guard.
- Audit toàn kỳ tự tính lại số tiền từ hàng nguồn, đối chiếu Dashboard 90 ngày và Tổng hợp theo các ngày mẫu; kiểm tồn/số dư chạy không âm, ca két khớp tiền và thời điểm chứng từ trong ca.
- Playwright dùng DB test riêng; các kiểm UI chỉ đọc trên DB local không xác nhận hoặc sửa hóa đơn mẫu để làm test qua.
- Trạng thái cuối, lệnh và bằng chứng xem `progress.md`; chỉ coi CI được xác minh khi run cho commit push đã success. Chưa thử native vật lý hoặc đánh giá dự báo trên doanh số thật; không tự xác nhận nguồn kế hoạch mua.
- Local cuối: backend 1.379/1.379, frontend 470/470, Playwright báo cáo/lịch/drilldown 14/14, UI đọc trực tiếp và xuất file 42/42. Typecheck/build/lint đạt (0 lỗi/14 cảnh báo cũ). Bằng chứng không chứa bí mật nằm ở `.local-tools/consistency-test/reports-*.log`, `reports-ui/`, `reports-dev-preservation.json`; dữ liệu bàn giao ở `report-dataset/` cùng thư mục ignore.
