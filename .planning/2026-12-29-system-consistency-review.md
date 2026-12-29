# Rà soát thiếu sót và bất đồng hệ thống · 29/12/2026

> Đây là báo cáo phát hiện trước triển khai tại `2821e1b`. Trạng thái khắc phục và bằng chứng mới xem [plan triển khai](2026-12-29-system-consistency/task_plan.md); không coi phát hiện lịch sử là kết luận lỗi còn tồn tại trên bản sau sửa.

## Phạm vi và kết luận

- Mã được rà: `2821e1bce719580d9b748e956c99376b32df3a06`, nhánh `codex/portable-operational-ui-20261215`.
- Skill áp dụng: `code-review-expert` và `fixing-accessibility`.
- Rà các đường đi đặt đơn → bếp → thu tiền → kho → hủy/hoàn; API/UI quản trị; dự báo; khả năng xuất trên native; tài liệu và cấu hình kiểm chứng.
- Đây là rà soát tĩnh kết hợp kiểm thử hiện có, không phải chứng nhận toàn bộ hệ thống hoặc kết quả kiểm thử dữ liệu vận hành.
- Đánh giá: **cần xử lý các vấn đề P1 trước khi coi luồng ngoại lệ vận hành đã hoàn chỉnh**. Không ghi nhận P0 trong phạm vi đã rà. Có 5 nhóm P1, 5 nhóm P2 và 1 nhóm P3; khác biệt giữa nhánh được trình bày riêng vì không tự nó chứng minh lỗi của nhánh hiện tại.
- Không sửa mã nghiệp vụ, không thay đổi dữ liệu database, không commit/push/deploy.

## Phát hiện ưu tiên cao

### F01 · P1 · Bếp có thể phục vụ trước khi nguyên liệu được giữ hoặc xuất

**Bằng chứng:** `backend/src/modules/orders/order-workflow.ts:14` cho phép đơn DELIVERY chưa thanh toán hoặc đơn được duyệt trả sau vào bếp. Tạo đơn tại `orders.service.ts:490` chỉ kiểm tra nguyên liệu; `inventory/order-ingredient-stock.ts:36` đọc tồn và trả kế hoạch, không ghi giữ nguyên liệu. Các đường thực xuất nguyên liệu là thanh toán tại `orders.service.ts:757`, `:829`, `:1036`; cập nhật trạng thái bếp tại `:1125` không thực xuất nguyên liệu.

**Tình huống:** tồn đủ một phần; hai đơn giao hàng hoặc trả sau cùng dùng nguyên liệu đó có thể vượt kiểm tra tạo đơn và cùng được chế biến. Khi một đơn thu tiền đã xuất kho, đơn còn lại có thể không thu được vì kiểm tra nguyên liệu thất bại. Không nhất thiết cần hai request đồng thời; hai đơn lần lượt trước khi thanh toán cũng đủ tạo rủi ro.

**Bất đồng:** bếp cho phép tiêu thụ trong khi kho vẫn coi nguyên liệu chưa sử dụng. Tồn thành phẩm `MenuItem.stockQuantity` được giữ là cơ chế riêng, không thay thế giữ nguyên liệu BOM dùng chung.

**Hướng xử lý:** chốt thời điểm giữ/xuất nguyên liệu cho đơn được vào bếp, bảo đảm chỉ ghi một lần và thanh toán không xuất lần hai. Kiểm thử hai món khác nhau dùng chung một nguyên liệu, đơn trả sau và đơn giao hàng đã phục vụ nhưng chưa thu.

**Mức kiểm chứng:** truy vết mã và 3 test workflow hiện có; chưa tái hiện giao dịch MySQL trong phiên này.

### F02 · P1 · Thiếu đường hủy và hoàn cho đơn đã thu tiền nhưng chưa phục vụ xong

**Bằng chứng:** `orders.service.ts:1314` chặn hủy khi `PAID`. `sales-return.service.ts:221` chỉ nhận trả hàng khi đồng thời `COMPLETED` và `PAID`; danh sách ứng viên cũng giới hạn như vậy tại `:65`.

**Tình huống:** khách trả trước rồi đổi ý khi đơn `PENDING`, hoặc bếp phát hiện không thể làm món ở `PREPARING`. Hủy và trả hàng đều từ chối. Việc giả chuyển đơn sang hoàn thành để mở hoàn tiền sẽ tạo lịch sử phục vụ sai.

**Hướng xử lý:** thêm luồng quản trị dừng phục vụ và hoàn tiền có đối chiếu giao dịch gốc, cọc đã áp dụng, hoàn trước đó và khoản đang chờ; liên kết chứng từ quỹ, có chống gửi lại. Chốt riêng cách xử lý kho của phần chưa làm, đã làm và phải bỏ.

**Mức kiểm chứng:** điều kiện chặn ở hai dịch vụ; đây là thiếu luồng nghiệp vụ, không phải khẳng định mọi ca hoàn tiền hiện có đều lỗi.

### F03 · P1 · Hủy đơn đang chế biến/sẵn sàng có thể tự trả lại tồn thành phẩm

**Bằng chứng:** `orders.service.ts:1293` chỉ chặn trạng thái hủy/hoàn thành và điều kiện thanh toán; vẫn nhận đơn chưa thu đang `PREPARING` hoặc `READY`. Tại `:1342`, hàm gọi `restoreMenuStockForOrder` (`:155`) trả lại lượng thành phẩm đã giữ, không nhận quyết định món có còn bán lại được không. `order-cancellation.service.ts:54` ghi hiệu ứng kho và để `inventoryWasteId: null`. Test `backend/test/orders/order-cancellation.spec.ts:117` có ca hủy cả hai trạng thái này.

**Tác động:** món đã làm hoặc cần bỏ có thể lại xuất hiện là hàng bán được. Đây là rủi ro phụ thuộc tình trạng vật lý thực tế; không được suy ra rằng mọi món hủy đều phải bỏ hoặc đều được hoàn kho.

**Hướng xử lý:** phân biệt giải phóng lượng giữ, nhập lại hàng đủ điều kiện, ghi hao hụt và chờ đối soát. Quyết định phải theo dòng món và lưu cùng transaction/audit.

### F04 · P1 · Quy tắc hết hạn chưa thống nhất với trả sau và loại đơn

**Bằng chứng:** `orders.service.ts:1425` chọn `PENDING + UNPAID + createdAt <= cutoff` cho mọi đơn. Không phân biệt `payLaterAuthorized`, loại đơn hoặc mốc vừa duyệt trả sau; khi đọc lại sau khóa ở `:1465` cũng chỉ kiểm trạng thái/phương thức thanh toán. `orderTimeoutScheduler.ts:10` mặc định quét mỗi phút với ngưỡng 60 phút.

**Tình huống:** một đơn tạo gần một giờ, vừa được Admin cho phép trả sau nhưng bếp chưa bắt đầu có thể bị hủy ngay ở lượt quét sau. Đơn giao còn hợp lệ cũng dùng chung hạn một giờ.

**Thiếu kiểm tra đầu vào liên quan:** `orders.controller.ts:176` dùng `parseInt` trực tiếp cho `timeoutMinutes`, không giới hạn số nguyên dương. Giá trị âm tạo mốc trong tương lai và có thể chọn cả đơn mới; endpoint này có quyền Admin nên không mô tả thành lỗ hổng gọi hủy công khai.

**Hướng xử lý:** định nghĩa chính sách/mốc hết hạn cho từng nhóm, tái kiểm tra điều kiện dưới khóa; validate ngưỡng bằng schema và có test cho đơn vừa duyệt trả sau, đơn giao, giá trị âm/0/không hợp lệ.

### F05 · P1 · Khóa giới hạn đăng nhập lấy từ header không được xác lập tin cậy

**Bằng chứng:** `backend/src/modules/auth/auth.controller.ts:9` lấy trực tiếp phần đầu `x-forwarded-for`; `auth.service.ts:20` dùng giá trị này làm khóa bộ đếm 5 lần/phút. Không thấy cấu hình trusted proxy trong `backend/src`.

**Điều kiện ảnh hưởng:** khi API có thể được gọi trực tiếp, hoặc proxy không ghi đè/làm sạch header, người gọi có thể tự thay giá trị làm khóa giới hạn. Vì vậy giới hạn không còn gắn với nguồn kết nối thực. Chưa kiểm cấu hình proxy của một deployment bên ngoài repo và không kết luận đã có sự cố thực tế.

**Hướng xử lý:** dùng địa chỉ kết nối hoặc `req.ip` với danh sách proxy tin cậy được cấu hình rõ; cân nhắc giới hạn theo tài khoản và nguồn, có dọn bộ đếm hết hạn và kho dùng chung nếu chạy nhiều instance. Kiểm thử header do client tự gửi so với proxy được tin cậy.

## Phần còn thiếu hoặc không thống nhất ở mức P2

### F06 · P2 · Giao diện hủy hóa đơn hẹp hơn khả năng API

`frontend/src/features/orders/invoiceViewModel.ts:27` chỉ cho hiện hủy khi `orderType === 'TAKE_AWAY'`. API `PATCH /api/orders/:id/void` và service không có giới hạn loại đơn tương ứng. Admin thiếu đường hủy trực tiếp cho đơn DELIVERY đủ điều kiện ở chi tiết Hóa đơn. Đơn tại bàn có thao tác riêng, nên không quy kết toàn bộ UI đều thiếu hủy đơn tại bàn.

Nên thống nhất khả năng nghiệp vụ trả từ backend và dùng ở các màn, sau khi chốt quy tắc F02/F03; không đơn thuần mở nút cho mọi trạng thái.

### F07 · P2 · Quản lý nhân viên chưa bao trọn vòng đời tài khoản

`backend/src/modules/auth/auth.routes.ts:11` chỉ có đăng nhập, `/me` và khóa/mở khóa; nhân viên có `GET /linkable-users` để liên kết tài khoản đã tồn tại. Trong các module nghiệp vụ đã tìm không có endpoint cấp tài khoản đăng nhập, đổi vai trò hoặc đặt lại/đổi mật khẩu. Tạo hồ sơ nhân viên không đồng nghĩa có tài khoản sử dụng hệ thống.

Đây là phạm vi chưa làm; `TASKS.md` cũng xác nhận đợt khóa tài khoản chưa bao gồm tạo tài khoản/đổi vai trò/đặt lại mật khẩu. Nên bổ sung workflow Admin và tự đổi mật khẩu, đồng thời thu hồi phiên phù hợp. Không suy ra đây là lỗi khóa/mở hiện có.

### F08 · P2 · Dự báo vận hành và kế hoạch mua chưa nối được dữ liệu thật

`forecasting.routes.ts:11` phục vụ dự báo demo. `frontend/src/features/reports/ForecastScreen.tsx:59` ghi rõ nguồn mô phỏng và baseline cùng thứ tuần trước. `operational-procurement.ts:198` luôn gọi bộ lập kế hoạch với `forecast: null`, `incoming: null`, `leadDaysByIngredient: null`, tồn/công thức rỗng; `/procurement-preview` vì thế luôn bị chặn. Test route hiện có xác nhận trạng thái chặn này.

Còn thiếu dự báo vận hành được xác minh, đơn mua đã xác nhận/ETA, thời gian giao nhà cung cấp và kết nối các nguồn đó với tính toán kế hoạch mua. Các phiếu nhập kho hiện có không tự thay thế đơn mua đang về. Việc chặn là hành vi an toàn có chủ ý; thiếu ở độ hoàn thiện sản phẩm, không phải lỗi cần bỏ guard hoặc thay dữ liệu thật bằng synthetic.

### F09 · P2 · Web và Expo native chưa ngang nhau ở xuất/in

`frontend/src/features/reports/EndOfDayReportScreen.tsx:47` và `:64` từ chối tải XLSX/in khi không phải web. `frontend/src/features/admin/PriceListScreen.tsx:138` trên native chỉ thông báo API đã chuẩn bị file và còn phải nối file saver.

Nếu nghiệm thu chỉ bản web, ghi rõ phạm vi hỗ trợ. Nếu nghiệm thu ứng dụng mobile, cần nối lưu/chia sẻ file và kiểm thử thiết bị thật. Viewport mobile của Playwright là web ở màn hẹp, không chứng minh Expo native hoạt động.

### F10 · P2 · Form có tên ô nhập nhưng chưa gắn lỗi với ô nhập dùng chung

`frontend/src/ui/Field.tsx:53` đã có `accessibilityLabel`; đây không phải lỗi thiếu mọi nhãn. Tuy nhiên component không tự tạo ID helper, không gắn `aria-describedby` và `aria-invalid` từ prop `error`. Helper ở `:74` chỉ có live region; người dùng trình đọc màn hình quay lại ô lỗi có thể không nhận được trạng thái và nội dung lỗi liên quan.

Theo skill accessibility, bổ sung ID ổn định cho helper, liên kết mô tả và trạng thái không hợp lệ trên web, giữ hỗ trợ native thích hợp. Kiểm tra bằng bàn phím và trình đọc màn hình. Chưa chạy audit DOM hoặc thiết bị trong phiên này; không đưa ra chứng nhận WCAG.

## F11 · P3 · Tài liệu và tiến độ không còn là một nguồn hiện trạng thống nhất

- `ARCHITECTURE.md:35` và `README.md:240` nói chưa có API/UI dự báo; route và màn dự báo demo đã có. Cần tách rõ demo và vận hành thật.
- `TASKS.md:25` còn ghi chưa có hủy một phần trên POS, trong khi phần cuối cùng của chính tệp mô tả luồng đã làm, và API hủy món hiện tồn tại.
- Các dòng voucher, logo, hao hụt còn `in_progress` đi cùng kết quả kiểm chứng lịch sử; nhiều dòng mới hơn báo đã kiểm rộng. Không nên dùng từng dòng cũ làm kết luận hiện trạng.
- Dòng redesign vẫn mô tả `AUDIT-ONLY`, allowlist rỗng và chưa triển khai; plan cùng tên hiện có B02/B06 hoàn thành local. Cần xác lập trạng thái hiện tại và lưu lịch sử riêng.

Hướng xử lý: một bảng nghiệm thu theo tính năng/mốc commit, tách trạng thái code, local tests, CI, native và triển khai; giữ nhật ký cũ nhưng đánh dấu đã được thay thế. Không xóa plan hoặc mã lịch sử trong đợt review này.

## Bất đồng giữa hai nhánh vừa sử dụng

So sánh **snapshot local** `origin/pKhanh` ở `5405bce` với HEAD `2821e1b`. Không gọi đây là kiểm tra trạng thái GitHub mới nhất ngoài các refs đã fetch trước đó.

1. **Hai cách tính VAT khác nhau.** Bản hiện tại `orders.service.ts:502` dùng `VAT = round((tổng món - giảm giá) × 8%)`, cộng thêm vào tiền phải trả. Snapshot `origin/pKhanh` dùng `VAT = round((tổng món - giảm giá) × 8 / 108)`, coi giá niêm yết đã gồm VAT. Với giá món 100.000 đ, không giảm giá/phí giao: lần lượt là tổng trả 108.000 đ và 100.000 đ. Đây là khác biệt chính sách giữa nhánh, không phải khẳng định POS và API hiện tại tính khác nhau. Khi dùng chung DB/bảng giá sau đổi nhánh cần chốt ngữ nghĩa giá và cách đối soát hóa đơn cũ; chưa xác minh dữ liệu local bị ảnh hưởng.
2. **Bộ tính năng báo cáo khác nhau.** Nhánh hiện tại có 5 tab Cuối ngày/Bán hàng/Dự báo/Hàng hóa/Thu chi (`ReportsWorkspaceScreen.tsx:10`); hai tab hàng hóa/thu chi tái dùng báo cáo cuối ngày. Snapshot `origin/pKhanh` có các screen riêng Khách hàng, Nhà cung cấp, Nhân viên, Kênh bán hàng, Nhập xuất tồn và P&L cùng bộ lọc khoảng ngày; các screen riêng đó không có ở HEAD hiện tại. Ngược lại nhánh hiện tại có các màn dự báo và truy vết riêng. Việc ghi đè local bằng nhánh portable không tự tích hợp các tính năng của nhánh trước.

Không khuyến nghị merge toàn bộ hai nhánh khi chưa thống nhất VAT, dữ liệu và phạm vi báo cáo. Trước hết lập danh sách tính năng muốn giữ rồi tích hợp từng phần có kiểm thử.

## Những điểm đã kiểm tra và không coi là lỗi hiện tại

- Không lặp lại kết luận cũ rằng nghỉ việc tương lai luôn chặn chấm công: `employee-attendance-punch.service.ts:226` đã xét ngày làm cuối bao gồm ngày đó.
- Không kết luận hoàn một phần hiện thiếu phân bổ giảm giá/VAT: `sales-return.service.ts:79` đã có phân bổ giá trị và phép chia tích lũy, kiểm lịch sử trước khi hoàn tiếp.
- Dashboard phân biệt giá trị hóa đơn và tiền trong két, đồng thời ghi chênh lệch BOM không phải lợi nhuận kế toán. Không coi hai chỉ tiêu khác nhau đó tự nó là bất đồng số liệu.

## Kiểm chứng trong phiên này

| Kiểm tra | Kết quả |
|---|---|
| `npm run test:frontend` | 113 file, **442/442** test đạt. Có cảnh báo deprecation của bộ công cụ kiểm thử; không coi là lỗi test. |
| `npm run typecheck` ban đầu | Không đạt do Prisma Client local còn schema nhánh cũ: thiếu `lockedAt`, `sessionVersion`, `CashDrawerShift`, các model mới. |
| `npm run prisma:generate --workspace=backend` | Đạt. Chỉ tạo lại client local, không migrate hoặc ghi DB. |
| `npm run typecheck` sau generate | Backend và frontend đều đạt. Vì vậy không quy các lỗi client cũ thành lỗi TypeScript của source hiện tại. |
| Vitest backend chọn lọc | **23/23**, 3 file thực sự được chọn: workflow đơn, operational procurement và route procurement. Mẫu lệnh có thêm tên `order-finished-stock.spec.ts` nhưng không có file khớp; không tính là đã kiểm thử file này. |
| Kiểm tra DB chỉ đọc | Có cấu hình dev/test; kiểm tra schema dev thất bại khi khởi tạo kết nối Prisma. Không truy vấn được schema hoặc migration đang áp dụng; không in URL hay thông tin bí mật. |
| Source migrations | 41 thư mục migration. Đây là số migration trong repo, không phải số đã áp dụng vào DB local. |
| MySQL integration, Playwright hệ thống, Expo native, CI từ xa | **Chưa kiểm chứng trong phiên này.** Không dùng kết quả lịch sử trong TASKS làm kết quả chạy mới. |
| `git diff --check` | Đạt trước/sau cập nhật tài liệu review. |

## Thứ tự xử lý đề xuất

1. Chốt cơ chế nguyên liệu khi đơn vào bếp, rồi hoàn thiện hủy/hoàn/hao hụt cho đơn trả trước và trả sau (F01–F03).
2. Chốt điều kiện hết hạn và đầu vào quét (F04); xử lý nguồn IP tin cậy cho đăng nhập (F05).
3. Thống nhất VAT và danh sách báo cáo cần giữ giữa hai nhánh trước khi tích hợp.
4. Đồng bộ khả năng hủy trên UI/API và bổ sung vòng đời tài khoản (F06–F07).
5. Hoàn thiện nguồn dữ liệu dự báo nếu thuộc mục tiêu vận hành; nghiệm thu riêng native và accessibility (F08–F10).
6. Cập nhật tài liệu nghiệm thu theo mốc commit (F11), sau đó chạy integration/E2E trên DB test độc lập.
