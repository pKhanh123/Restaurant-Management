# Kế hoạch: Dự báo nhu cầu món và gợi ý nhập nguyên liệu

## Goal
Triển khai luồng quản trị dự báo số phần từng món cho 7 ngày tới, quy đổi sang nhu cầu nguyên liệu và gợi ý nhập hàng có giải thích, kèm đánh giá ngoài mẫu có thể tái lập.

## Next Step
API/UI demo và kết nối kế hoạch mua từ nguồn Admin xác nhận đã có; xem plan khắc phục 29/12. Tiếp tục đánh giá bằng doanh số thật khi có nguồn, không tự kích hoạt ML từ synthetic. Demo Docker đã chạy đơn SYN- → ML → gợi ý nhập, chưa kích hoạt ML trong ứng dụng.

## Current Phase
Phase 3: Pipeline dữ liệu và baseline (đánh giá phương pháp trên dữ liệu ngoài); mục kiểm kê dữ liệu bán thật ở Phase 1 vẫn chờ nguồn hợp lệ

## Phases

### Phase 1: Kiểm kê dữ liệu và phạm vi
- [x] Xác nhận giao thức đầu ra, baseline và đánh giá 7 ngày với người dùng.
- [x] Xác định Order, OrderItem, hủy/trả hàng, MenuItemIngredient, Ingredient và InventoryTransaction trong schema.
- [x] Ghi nhận seed chỉ tạo 25 đơn và chưa thể dùng làm bằng chứng ML.
- [x] Tạo công cụ kiểm kê chỉ đọc, typecheck đạt.
- [ ] Đếm dữ liệu bán thật theo ngày/món khi có kết nối tới DB thật; DB demo mô phỏng đã kiểm kê riêng 224 ngày/7 món.
- [x] Quyết định nguồn thí nghiệm: Mendeley CC BY 4.0 là dữ liệu ngoài để đánh giá phương pháp; MySQL demo chỉ kiểm thử kỹ thuật; không phụ thuộc HAVI.
- [x] Ghi kết quả kiểm kê nguồn local và giới hạn sử dụng dữ liệu ngoài vào findings.md.
- [x] Ghi kết quả kiểm kê DB demo, checksum, nguồn synthetic và giới hạn suy luận vào findings.md.
- **Status:** in_progress

### Phase 2: Đặc tả dữ liệu và giao thức đánh giá
- [ ] Chốt nhãn số phần thực bán sau hủy món, hủy đơn và trả hàng; xác định ngày theo Asia/Ho_Chi_Minh.
- [ ] Định nghĩa lịch món có bán, ngày đóng cửa, thiếu dữ liệu và cách xử lý món mới.
- [x] Khóa 8 tuần cuối làm test; trên phần trước dùng các fold dự báo 7 ngày cách nhau 7 ngày. Baseline không huấn luyện tham số; ML sẽ huấn luyện lại tại từng mốc.
- [x] Đặc tả hai baseline: cùng thứ tuần trước và trung bình cùng thứ 4 tuần trước.
- [x] Cài và kiểm thử hai baseline trên panel ngày-món đầy đủ, holdout 56 ngày.
- [x] Đặc tả WAPE toàn bộ món/ngày, MAE từng món, bias thiếu/thừa, MAE theo horizon 1-7 và coverage khoảng 80%.
- [x] Khóa phiên bản CSV Mendeley bằng DOI, SHA-256; chỉ đọc ngày và 7 cột số phần; script bác ngày thiếu/trùng, lượng âm, thiếu cột và sai checksum. ML vẫn cần version mô hình riêng.
- **Status:** pending

### Phase 3: Pipeline dữ liệu và baseline
- [x] Tạo MySQL demo riêng, 36 migrations, seed 224 ngày có nhãn synthetic và audit nguồn; chạy 20 fold dev + 8 fold test cho hai baseline.
- [x] Tạo phép dựng snapshot bán ròng theo mốc as-of, kiểm thử return tương lai và ngày Việt Nam.
- [x] Tạo backtest hai baseline với fold 7 ngày và snapshot riêng từng origin; kiểm thử 7/7 đạt.
- [ ] Tạo bộ trích xuất dữ liệu chỉ đọc từ đơn hợp lệ; kiểm thử các trường hợp hủy/trả và múi giờ.
- [x] Chuẩn hóa panel ngày-món Mendeley 2015-01-01 đến 2015-11-07 (311 ngày, 7 món); output ghi DOI, giấy phép, SHA-256 và nhãn `external_mendeley`, không trộn dữ liệu seed.
- [x] Cài môi trường ML Docker riêng với image digest và toàn bộ phiên bản Python dependency khóa; runner baseline/ML tái lập theo cùng origin.
- [x] Xuất CSV 5.880 dòng dự báo từng fold/ngày/món/mô hình vào `.local-tools/forecast-results/` cùng JSON provenance; runner báo WAPE, bias, thiếu/thừa, MAE theo món và horizon.
- **Status:** in_progress

### Phase 4: Thử nghiệm và chọn mô hình ML
- [x] Huấn luyện một Random Forest global cố định với lag 7 ngày, thứ trong tuần, chỉ số ngày và món; huấn luyện lại bằng quá khứ tại từng origin Mendeley.
- [x] Chạy cùng 32 origin development và 8 origin test, cùng quan sát cho ML và cả hai baseline; không dùng dữ liệu tương lai làm feature.
- [x] Báo WAPE, MAE, bias, thiếu/thừa theo món và horizon trên test 8 tuần của dữ liệu ngoài; cấu hình ML cố định trước khi đọc test.
- [x] Hiệu chỉnh khoảng 80% từ residual development ngoài mẫu theo món/horizon và đo coverage test trên dữ liệu ngoài.
- [ ] Chỉ kích hoạt ML nếu WAPE test tốt hơn baseline tốt nhất; nếu không, dùng baseline và ghi rõ lý do.
- **Status:** in_progress

### Phase 5: Quy đổi nguyên liệu và gợi ý nhập
- [x] Chạy thử dự báo 7 ngày → nguyên liệu → gợi ý trên DB demo, với lead time giả định 2 ngày và cảnh báo hàng đang về chưa có dữ liệu.
- [x] Chạy lại DB demo trong Dev Container: 3.344 đơn hoàn tất, 21 hủy, 14 trả; ML trên snapshot theo origin vượt baseline trên test mô phỏng và tạo 7 gợi ý nguyên liệu không ghi kho.
- [x] Cài hàm thuần tính nhu cầu 7 ngày từ công thức hiện tại, tồn và mức dự phòng; kiểm thử không ghi dữ liệu.
- [ ] Quy đổi dự báo từng món bằng công thức nguyên liệu hiện hành; ghi rõ giới hạn khi công thức thay đổi.
- [ ] Tính nhu cầu trong thời gian chờ nhà cung cấp, tồn hiện tại, hàng đã đặt và mức dự phòng khi dữ liệu có đủ.
- [ ] Chỉ tạo gợi ý để quản lý duyệt; không tự tạo phiếu nhập hay điều chỉnh tồn kho.
- [ ] Thử nghiệm các trường hợp thiếu công thức, món mới, tồn âm, ngày không bán và dữ liệu ít.
- [ ] Đánh giá sai số nguyên liệu bằng dữ liệu có BOM; không tuyên bố bộ dữ liệu ngoài có tồn kho/công thức thật.
- **Status:** pending

### Phase 6: API và giao diện quản trị
- [x] API Admin demo và kế hoạch mua operational baseline có nguồn/mốc dữ liệu; kiểm tra phân quyền. Hiệu năng mô hình trên dữ liệu vận hành vẫn chưa xác minh.
- [x] Có màn Dự báo và panel kế hoạch mua 7 ngày, món/nguyên liệu và trạng thái thiếu dữ liệu.
- [x] Hiển thị mã baseline, thời điểm/mốc dữ liệu và nguồn; không tuyên bố khoảng tin cậy chưa được kiểm chứng.
- [ ] Kiểm thử API, giao diện và dữ liệu rỗng/lỗi mà không làm gián đoạn POS/KDS.
- **Status:** pending

### Phase 7: Nghiệm thu và bàn giao
- [x] Thêm CI cho PR/push chạy typecheck, frontend test và backend test với MySQL test riêng; local đã xác minh frontend và backend smoke.
- [ ] Chạy kiểm thử liên quan và hồi quy backend/frontend; ghi commit, lệnh và kết quả vào progress.md.
- [ ] Viết báo cáo đồ án: nguồn dữ liệu, giấy phép, chia theo thời gian, hai baseline, ML, sai số và giới hạn ngoại suy.
- [ ] Demo từ dự báo 7 ngày đến gợi ý nhập hàng với dữ liệu đã ghi rõ nguồn.
- [ ] Rà soát bảo mật, tài liệu vận hành và nhánh Git; bàn giao các điểm còn giới hạn.
- **Status:** pending

## Decisions Made
| Quyết định | Lý do |
|---|---|
| Dự báo theo ngày-món, horizon 7 ngày | Trực tiếp phục vụ tính nguyên liệu và kế hoạch nhập hàng |
| Test 8 tuần cuối, backtest theo mốc 7 ngày | Mô phỏng cách dự báo sẽ được dùng trong vận hành |
| WAPE test quyết định ML hay baseline | So sánh trên tổng số phần, cùng tập quan sát |
| Không phụ thuộc HAVI | Trang hiện yêu cầu đăng nhập và thể lệ giới hạn người tham gia NIU |
| Dùng MySQL demo mô phỏng riêng cho luồng kỹ thuật | Không có DB thật đang chạy; dữ liệu tổng hợp phải tách khỏi số liệu doanh nghiệp và ghi nhãn |
| Tạo plan riêng trong .planning | Giữ nguyên lịch sử kế hoạch của công việc cũ |

## Errors Encountered
| Lỗi | Lần thử | Cách xử lý |
|---|---|---|
| Tìm nhầm tên template analytics_task_plan.md | 1 | Đọc script initializer và dùng -Template analytics đúng cách |
| MySQL dev 127.0.0.1:3307 ban đầu không chạy; Docker/MySQL không có trên PATH | 1 | Cài MySQL portable tại `.local-tools`, mở server demo trên 3307 và kiểm kê DB synthetic riêng; vẫn chưa có DB bán thật |
| Vitest không tạo được cache trong sandbox chỉ đọc | 1 | Chạy kiểm thử ngoài sandbox sau khi được cấp quyền; 3/3 đạt |
| Lệnh npm không có trên PATH | 1 | Dùng node gọi trực tiếp TypeScript và Vitest trong node_modules |
| Bộ xác minh YAML cục bộ ban đầu coi `pull_request: null` là thiếu trigger | 1 | Sửa phép kiểm thành `Object.hasOwn(p.on, 'pull_request')`; YAML parse đạt |
| Toàn bộ backend Vitest trên Windows không có kết quả sau vài phút | 1 | Dừng suite, chạy smoke 11/11 đạt; cần xem kết quả CI Linux sau khi push |
| PR CI `48010007272` lỗi trùng mã nhân viên trong test MySQL | 1 | Helper cũ dùng `FOREIGN_KEY_CHECKS` trên Prisma pool rồi `TRUNCATE` qua kết nối khác; chuyển dọn bảng sang một transaction và khôi phục bộ đếm ID, commit `5bec5e5`; chờ CI mới |
| Test local sau lần sửa đầu lỗi vì fixture giả định ID bắt đầu từ 1 | 1 | Đặt lại `AUTO_INCREMENT` sau transaction; test snapshot dùng ID thực của fixture; 66/66 test trọng điểm đạt |
| PR CI `48017227402` còn lỗi 27 test do token/actor ID cố định sau seed | 2 | Đổi toàn bộ suite seed liên quan sang ID truy vấn từ tài khoản vừa seed, bỏ reset `AUTO_INCREMENT`; Dev Container đạt 136/136 file và 1.138/1.138 test backend. PR CI `48215532762` xanh cả hai job trên `db2b77b`. |

## 2026-12-15: tranche trích xuất bán ròng

- Giới hạn truy vấn chỉ đọc theo khoảng ngày kinh doanh UTC+07:00, món được chọn và mốc tính; chỉ lấy đơn hoàn tất và lượt trả hoàn tất đã biết đến mốc tính.
- Log ORDER_VOID được hai luồng hủy toàn đơn ghi để kiểm toán; trạng thái đơn đã loại các bản ghi này, không trừ log thêm lần nữa. Chưa thấy luồng ghi hủy một phần độc lập trên nhánh này; chưa khẳng định đã xử lý nghiệp vụ đó.
- Chạy 14/14 unit test nhóm dự báo và backend typecheck. MySQL test riêng chạy 36 migration và xác nhận đơn hủy/ngoài khoảng bị loại, ranh giới 00:00 giờ Việt Nam được giữ, lượt trả chỉ trừ sau mốc đã hoàn tất (3,5 → 2,5). Chưa kiểm chứng dữ liệu bán thật hoặc hủy món một phần; chưa nối API/UI.

## Notes
- Plan này theo dõi tiến độ triển khai; mỗi mục chỉ đánh dấu xong sau khi có bằng chứng kiểm chứng.
- Nếu dữ liệu thực không đủ, thí nghiệm dữ liệu ngoài và demo tích hợp phải được ghi nhãn riêng.
- Không tự push hoặc triển khai lên môi trường thật khi chưa có yêu cầu cụ thể.

## 2026-12-15: Demo Admin đọc dự báo trực tiếp
- Vào Báo cáo → Dự báo 7 ngày; điểm neo cố định là 30/11/2026, cửa sổ trình diễn là 01–07/12/2026. Baseline lấy số phần bán ròng cùng thứ tuần trước. Không coi đây là dự báo đang vận hành.
- Nguồn lịch sử có ba trạng thái: đã xác minh mở bán, đóng cửa theo lịch khai báo, và thiếu bằng chứng. Ngày mở bán đã xác minh có thể là 0 phần; đóng cửa hoặc thiếu dữ liệu không điền 0. Bộ seed hiện không khai báo ngày đóng cửa; ca đóng cửa được kiểm thử bằng fixture riêng.
- Đã đối soát SYN-MENU-1 ngày 28/11 trên MySQL demo: báo cáo Hàng hóa ghi nhận 5 phần trước trả, trừ 1 phần trả hoàn tất trước mốc, baseline 05/12 là 4 phần. Đây là trả một phần; không phải hủy một phần. Nhánh này chỉ thấy luồng ghi ORDER_VOID cho hủy cả đơn, không trừ log đó lần nữa, và chưa xác nhận nghiệp vụ hủy món một phần có tín hiệu độc lập.
- Cấu hình tùy chọn FORECAST_DEMO_DATABASE_URL với tài khoản MySQL quyền SELECT trên đúng schema crispy_bite_forecast_demo. Không dùng DATABASE_URL của hệ thống làm nguồn thay thế. Không có tích hợp mua hàng, ghi tồn hoặc đơn nhập.
- Nghiệm thu: backend forecast 19/19, frontend Báo cáo 4/4, typecheck hai phía và web build đạt. Playwright desktop/mobile 2/2 trên tài khoản nguồn SELECT, API trả 403 đối với POS/KDS; so sánh trước/sau không đổi giao dịch kho, số lượng tồn hoặc số phiếu nhập ở cả hai schema thử nghiệm.

## 2026-12-15: Chốt an toàn với hủy một phần món
- Nhánh hiện chỉ có writer ghi ORDER_VOID cho hủy cả đơn. Schema và Báo cáo cuối ngày → Hủy món đọc được ITEM_CANCEL, nhưng không có luồng POS/API sản xuất bản ghi đó để xác nhận OrderItem.quantity là số ban đầu hay số còn lại. Trả một phần là nghiệp vụ riêng.
- Hủy cả đơn vẫn loại theo trạng thái; không trừ ORDER_VOID lần nữa. Đơn hoàn tất không có ITEM_CANCEL tính quantity trừ trả hoàn tất đến mốc as-of như trước. Nếu có ITEM_CANCEL thì không cộng/trừ đoán, kể cả khi event ghi sau as-of vì quantity lưu hiện tại có thể đã đổi. Bộ trích xuất báo lỗi có ngày/món; demo giữ null cho đúng món/ngày bị ảnh hưởng và giữ nguyên các ô còn lại.
- Hợp đồng đề xuất cho writer riêng: trước khi hoàn tất/thanh toán, giảm quantity còn bán và ghi ITEM_CANCEL có khóa chống ghi trùng trong cùng giao dịch; không chỉnh tiền/kho ngoài nghiệp vụ POS. Chỉ đánh dấu lịch sử là đã đối soát khi writer có bằng chứng nhất quán với báo cáo và tồn kho. Hàng đã thanh toán xử lý qua nghiệp vụ trả hàng hiện có. Chưa bật nhập dữ liệu thật hay thay đổi tồn kho.
- Nghiệm thu: 23/23 test dự báo, backend typecheck và lint file đổi đạt. Ca MySQL riêng đối chiếu báo cáo Hàng hóa vẫn đọc 5 phần đã lưu, báo cáo Hủy món ghi 2 phần từ ITEM_CANCEL giả, và forecast từ chối ở cả hai phía mốc hủy thay vì đoán 5 hay 3; không thay đổi số giao dịch kho/phiếu nhập. Fixture tự rollback.

## Rà soát hồi quy phiên hiện tại

- Mục tiêu: hiển thị từng ô dự báo demo có bằng chứng ngay cả khi trạng thái toàn kỳ chưa đủ; chặn đầu vào tồn kho và hàng đang về mâu thuẫn trong phép xem trước chỉ đọc.
- Tiêu chí nghiệm thu: ca test giữ `null` tách khỏi `0`, từ chối vị thế tồn trùng và lượng đã nhận vượt lượng đặt; typecheck, lint và test liên quan đạt.
- Kết quả local: backend forecast 57/57, frontend màn báo cáo 8/8, typecheck hai phía và lint file đổi đạt. Không có `TEST_DATABASE_URL` nên chưa chạy suite MySQL hoặc Playwright. API dự báo vẫn chỉ đọc nguồn SYN; API mua hàng vẫn chặn vì thiếu feed đơn mua xác nhận, ETA và lead time.
- Trạng thái: hoàn tất các sửa lỗi đã xác định trong code hiện có; các phase dữ liệu vận hành, đánh giá ML thực và theo dõi sau triển khai còn chờ bản xuất đã ẩn thông tin nhạy cảm do người dùng cung cấp.
