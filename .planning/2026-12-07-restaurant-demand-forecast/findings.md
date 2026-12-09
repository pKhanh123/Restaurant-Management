# Findings — dự báo nhu cầu nhà hàng

## Data Sources
| Nguồn | Vị trí | Quy mô đã biết | Trường chính | Giới hạn |
|---|---|---|---|---|
| Đơn hàng repo | backend/prisma/schema.prisma | Chưa kiểm database thật | Order.createdAt/status, OrderItem.menuItemId/quantity | Cần xử lý hủy/trả; số ngày thực chưa biết |
| Seed repo | backend/prisma/seed.ts | 25 đơn mẫu | Đơn và món mẫu | Không đủ để chứng minh hiệu năng ML |
| Mendeley Restaurant Sales Data with Features | https://data.mendeley.com/datasets/xv5kp6mxv7/1 | Hơn 2 năm, 7 món | Phần bán theo ngày, lịch, thời tiết | Dữ liệu ngoài; không có BOM/tồn kho của repo; CC BY 4.0 |
| HAVI QSR Kaggle | https://www.kaggle.com/competitions/2026-havi-niu-hackathon/rules | 5 năm, 50 món, 15 nhà hàng theo mô tả | Ngày, món, nhà hàng | Cuộc thi giới hạn sinh viên NIU; chưa có quyền tải trong phiên hiện tại |

## Requirements
- Dự báo số phần từng món trong 7 ngày kế tiếp, chỉ dùng dữ liệu biết trước mốc dự báo.
- So với seasonal naive tuần trước và trung bình cùng thứ 4 tuần.
- Test 8 tuần cuối không dùng khi chọn mô hình.
- Chỉ dùng ML trong gợi ý nhập nếu WAPE test tốt hơn baseline tốt nhất.
- Tính nhu cầu nguyên liệu và gợi ý nhập để quản lý duyệt, không tự nhập kho.

## Research Findings
- Backend có báo cáo tổng hợp theo ngày và kho có ngưỡng minThreshold cố định; chưa có mô hình dự báo.
- Giao diện báo cáo có thể mở rộng tại frontend/src/features/reports/ReportsWorkspaceScreen.tsx.
- 5 skill skforecast đã cài: baseline-forecasting, backtesting-configuration, forecasting-multiple-series, metric-selection, prediction-intervals.

## Technical Decisions
| Quyết định | Lý do |
|---|---|
| Không trộn dữ liệu Mendeley/HAVI với dữ liệu bán thật khi báo cáo kết quả | Giữ nguồn và phạm vi suy luận rõ ràng |
| Dự báo là hỗ trợ quyết định, quản lý duyệt nhập | Tránh tác động kho sai khi dự báo chưa chắc chắn |

## Issues Encountered
| Vấn đề | Cách xử lý |
|---|---|
| Kaggle HAVI chưa truy cập file trong phiên không đăng nhập, Accept Rules bị vô hiệu | Không dùng làm nguồn dữ liệu bắt buộc |
| Root task_plan.md/findings.md/progress.md thuộc việc cũ | Tạo plan có tên riêng dưới .planning |

## Resources
- https://github.com/skforecast/skforecast/tree/main/skills
- https://data.mendeley.com/datasets/xv5kp6mxv7/1
- https://www.kaggle.com/competitions/2026-havi-niu-hackathon/rules

## Skill bổ sung 2026-12-07
- Đã cài 9 skill K-Dense-AI: paper-lookup, literature-review, scientific-writing, peer-review, scikit-learn, scientific-visualization, statsmodels, citation-management, scientific-critical-thinking.
- scikit-learn/statsmodels hỗ trợ thử nghiệm mô hình; paper-lookup/literature-review hỗ trợ tổng quan; scientific-critical-thinking hỗ trợ kiểm định rò rỉ và giới hạn kết luận; các skill còn lại dùng cho báo cáo.
- Skill là hướng dẫn cho Codex, chưa cài thư viện Python hoặc tạo dữ liệu.

## Kiểm kê và đặc tả thực thi — 2026-12-07

- Database dev trong `.env` trỏ tới MySQL `127.0.0.1:3307`; cổng không mở. Máy không có lệnh Docker, MySQL hay dịch vụ MySQL đang chạy. Chưa thể khẳng định số ngày, số đơn hoặc số món bán thật. Không coi 25 đơn seed là dữ liệu đánh giá.
- Đã thêm `backend/src/scripts/forecast-data-audit.ts` (chỉ đọc): đếm đơn hoàn tất/hủy, dòng món, dòng trả, sự kiện hủy, số ngày có đơn hoàn tất, số món có bán, khoảng ngày. Kết quả sẽ ghi `source: local_database`; số ngày quan sát **không** chứng minh ngày mở bán hay dữ liệu không phải seed.
- Nhãn đề xuất: số phần thực bán theo `Order.completedAt` quy về `Asia/Ho_Chi_Minh`, chỉ đơn `COMPLETED`; trừ `OrderReturnLine` thuộc phiếu `COMPLETED`, quy về ngày bán gốc. Khi tạo fold tại mốc T, chỉ trừ phiếu trả có `completedAt <= T` để tránh dùng thông tin tương lai. Đơn hủy bị loại toàn bộ; `ORDER_VOID` chỉ là audit. Hiện không tìm thấy writer `ITEM_CANCEL`, vì thế phải kiểm tra kỹ trước khi coi `OrderItem.quantity` là số gốc hay số ròng.
- Schema không có lịch mở/đóng cửa theo ngày hoặc lịch khả dụng của từng món. Không tự biến ngày trống thành lượng bán 0, và không backtest khi chưa xác minh calendar đầy đủ. `MenuItem.createdAt` chỉ cho biết ngày tạo, không chứng minh ngày bắt đầu bán. Món mới cần trạng thái chưa đủ lịch sử, không dùng công thức trung bình 4 tuần.
- `MenuItemIngredient` là công thức hiện tại, không có hiệu lực theo thời gian. Có thể dùng cho gợi ý nguyên liệu hiện tại, không được trình bày phép quy đổi quá khứ như công thức lịch sử.
- Baseline runner `backend/src/modules/forecasting/backtest.ts` yêu cầu panel ngày-món đầy đủ, tối thiểu 35 ngày phát triển + 56 ngày test; cố định 8 tuần cuối, origin cách nhau 7 ngày. WAPE bằng tổng sai số tuyệt đối / tổng thực bán, null khi mẫu số 0; bias = dự báo trừ thực tế; báo cáo thiếu/thừa riêng, MAE theo món và horizon.
- Chưa có dữ liệu để chọn ML hay tính coverage khoảng 80%. Mọi quyết định model vẫn chờ backtest trên dữ liệu có nguồn rõ ràng.
- `sales-panel.ts` tạo snapshot ngày-món từ đơn hoàn tất, trừ dòng trả hoàn tất chỉ khi `return.completedAt <= asOf`; ngày bán dùng `completedAt` tại Asia/Ho_Chi_Minh. Caller phải cung cấp lịch ngày đã xác minh và danh sách món đủ điều kiện; nếu có đơn ở ngày chưa xác minh trong khoảng sẽ báo lỗi. Runner nhận snapshot riêng cho từng origin, vì dùng một bảng doanh số ròng cuối kỳ cho mọi fold sẽ rò rỉ các khoản trả xuất hiện sau mốc dự báo.

## Giao thức đánh giá cần giữ cố định

- Đơn vị quan sát là `(origin, menuItemId, targetDate)`, horizon 1–7. Test là 56 ngày cuối của chuỗi đã xác minh, tương đương 8 origin cách nhau 7 ngày. Development dùng các origin 7 ngày trước test, không lấy quan sát test để chọn cấu hình.
- Mọi model và baseline phải dự báo đúng cùng các quan sát. Baseline 1 lấy giá trị cùng thứ tuần trước, baseline 2 lấy trung bình bốn tuần cùng thứ. Với món mới dưới 28 ngày lịch sử, không dùng baseline 2.
- WAPE = `sum(abs(yhat-y))/sum(y)` trên toàn bộ quan sát, chỉ tính khi tổng y > 0. MAE theo món và horizon 1–7; bias có dấu `sum(yhat-y)`, đồng thời báo tổng thiếu và thừa riêng. Khoảng 80% chỉ báo coverage khi đã có khoảng dự báo ngoài mẫu được hiệu chỉnh từ development.
- Dataset, thời điểm chụp dữ liệu, code revision, seed/synthetic/external flag, lịch ngày mở bán và tham số model phải được lưu cùng kết quả. Dataset Mendeley chỉ dùng để chứng minh phương pháp dự báo, không dùng làm dữ liệu bán của nhà hàng này hoặc đánh giá lượng nguyên liệu.
- Model ML chỉ được dùng cho gợi ý nhập khi WAPE test thấp hơn **baseline tốt nhất trên cùng test**. Test không được dùng để lặp nhiều cấu hình rồi chọn lại. Nếu chưa có test hợp lệ thì không khẳng định ML tốt hơn và không hiển thị độ tin cậy đã hiệu chỉnh.

## Gợi ý nhập nguyên liệu độc lập với mô hình

- `procurement.ts` tính nhu cầu 7 ngày bằng dự báo số phần × công thức hiện hành, cộng `Ingredient.minThreshold` làm mức dự phòng rồi trừ `Ingredient.currentStock`. Kết quả chỉ là con số gợi ý và lý do, không ghi phiếu nhập hay điều chỉnh kho.
- Thời gian chờ nhà cung cấp được đưa vào ước lượng thiếu nguyên liệu trước lúc hàng về. Schema `Supplier` chưa có lead time và chưa có thực thể đơn đặt hàng đang về; phải cung cấp lead time khi dùng và cảnh báo quản lý kiểm tra hàng đang về. Nếu lead time > 7 ngày thì horizon hiện tại chưa đủ để chốt lượng nhập.
- Món thiếu công thức được liệt kê rõ; phép tính nguyên liệu còn thiếu, không được coi tổng gợi ý là đầy đủ. Chưa có khoảng dự báo 80% đã hiệu chỉnh nên chưa thể đưa ra mức tin cậy cho lượng nhập.

## Dữ liệu demo MySQL mô phỏng

- Người dùng yêu cầu tạo dữ liệu MySQL tự động. Máy hiện không có MySQL, Docker hoặc WSL; đã bắt đầu tải MySQL Community 8.4 ZIP chính thức để chạy cục bộ. Tham khảo tài liệu Oracle về [cài ZIP Windows](https://dev.mysql.com/doc/refman/8.4/en/windows-installation.html) và [khởi tạo data directory](https://dev.mysql.com/doc/refman/8.4/en/data-directory-initialization.html).
- Script `backend/src/scripts/seed-forecast-demo.ts` cố định seed 20261207, 224 ngày từ 2026-04-21, 7 món, đơn theo ngày, cuối tuần và xu hướng nhẹ, đơn hủy, trả hàng; có công thức và tồn kho minh họa. Chỉ chạy khi `DATABASE_URL` trỏ đúng `crispy_bite_forecast_demo`, database phải trống; mọi đơn có mã `SYN-` và notes `SYNTHETIC_FORECAST_DEMO_v1`.
- Dữ liệu này dùng để kiểm thử kỹ thuật và demo quy trình. **Không** trình bày sai số đo trên dữ liệu mô phỏng như hiệu năng dự báo doanh số thực tế. Tồn kho/công thức chỉ là dữ liệu minh họa, không được suy diễn thành lịch sử nhập/xuất kho thật.

### Kết quả đã chạy trên MySQL demo

- ZIP MySQL 8.4.13 tải đủ và khớp MD5 `7b94489d5524dea9b27097068bea25a8` theo trang tải Oracle. Server cục bộ nghe trên `127.0.0.1:3307`; 36/36 Prisma migrations đã áp dụng. Credentials demo lưu trong `.local-tools/forecast-demo.env` bị Git bỏ qua; `.env` dự án không thay đổi.
- Audit trên `crispy_bite_forecast_demo`: 3.365 đơn đều có tiền tố `SYN-`, gồm 3.344 đơn hoàn tất và 21 đơn hủy; 14 dòng trả hàng hoàn tất; 224 ngày có đơn hoàn tất từ 2026-04-21 đến 2026-11-30; 7 món có bán. Vì script sinh đơn mỗi ngày nên **lịch 224 ngày mở bán đã biết theo thiết kế mô phỏng**.
- Backtest demo: 20 origin development và 8 origin test cuối. Baseline cùng thứ tuần trước WAPE development 0,592750, test 0,592742; trung bình cùng thứ 4 tuần WAPE development 0,473148, test 0,439264. Chọn baseline 4 tuần từ development; test chỉ báo cáo. Đây chỉ là hiệu năng trên dữ liệu mô phỏng do script tạo.
- Đã tạo dự báo demo từ 2026-12-01 tới 2026-12-07 và quy đổi sang gợi ý nguyên liệu bằng công thức/tồn mô phỏng, lead time giả định 2 ngày. Không có khoảng 80% hay ML được chọn; không có API/UI ở giai đoạn này.
- Chạy lại `scripts/setup-forecast-demo.ps1` không nhân đôi dữ liệu: migration không còn pending, seed nhận diện dataset đã có và audit giữ nguyên 3.365 đơn.

## Kiểm kê nguồn bán thật sau khi mở PR quy trình chất lượng — 2026-12-07

- Cấu hình `.env` trỏ đến `crispy_bite_dev` tại `127.0.0.1:3307`. MySQL portable 8.4.13 khởi động được và đã dừng sạch sau kiểm tra.
- Audit chỉ đọc trên `crispy_bite_dev` trả lỗi xác thực của user `crispy_bite`. Kiểm tra `SHOW DATABASES LIKE 'crispy_bite_dev'` bằng tài khoản quản trị local không trả hàng nào: database dev **không tồn tại trên instance portable này**. Không suy ra trạng thái của database ở máy hoặc server khác.
- Do chưa có nguồn bán thật truy cập được, không có số ngày, đơn hoặc món thực để làm tập huấn luyện/holdout. Dữ liệu `crispy_bite_forecast_demo` vẫn là mô phỏng, không được dùng để tuyên bố hiệu năng thực tế. Bước phương pháp tiếp theo là kiểm tra quyền và tải bộ Mendeley; dữ liệu bán thật cần được audit khi người dùng cung cấp kết nối hợp lệ.

## Bộ dữ liệu Mendeley để đánh giá phương pháp — 2026-12-07

- Nguồn: Fabian Taigel, [Restaurant Sales Data with Features, version 1](https://data.mendeley.com/datasets/xv5kp6mxv7/1), DOI `10.17632/xv5kp6mxv7.1`, giấy phép [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Nếu phát hành bản chuyển đổi hoặc kết quả, phải ghi nguồn, giấy phép và các thay đổi.
- API công khai của chính Mendeley cung cấp `data_preprocessed.csv`, 962.803 byte, SHA-256 `eb7d66f029043e000016015666410ab0b6921d268b20c290a01b1c8949673e8b`. Đã tải vào `.local-tools/datasets/mendeley-restaurant-sales-v1/` (Git bỏ qua) và đối chiếu cả kích thước lẫn checksum.
- CSV phân cách bằng `;`, có 760 dòng, 293 cột, gồm 7 cột số phần `CALAMARI`, `FISCH`, `GARNELEN`, `HAEHNCHEN`, `KOEFTE`, `LAMM`, `STEAK`. Ngày `DEMAND_DATE` theo dạng tháng.ngày.năm (có 14 dòng với ngày 31), từ 2013-10-04 tới 2015-11-07, không trùng hoặc đảo thứ tự.
- Có 5 ngày lịch vắng mặt: 2013-12-25; 2014-12-24, 25, 26, 31. Không tự coi là lượng bán 0 hoặc ngày nghỉ vì metadata không chứng thực lịch mở cửa. Đoạn 2015-01-01 tới 2015-11-07 có 311 ngày liên tục, đủ để xây panel 7 món/ngày và giữ 56 ngày cuối làm test. Cần ghi rõ việc chọn đoạn này trước khi thử mô hình.
- 7 cột mục tiêu không có ô trống hoặc giá trị âm. CSV có nhiều biến đã tiền xử lý, tổng cùng ngày, lag và thời tiết; không dùng trực tiếp chúng cho dự báo 7 ngày nếu chưa chứng minh chỉ biết trước tại từng origin. Bắt đầu bằng mục tiêu gốc và đặc trưng lịch, tự tính lag từ lịch sử từng fold.
- Bộ dữ liệu này thuộc một nhà hàng ở Stuttgart, Đức; không phải doanh số của Crispy Bite. Nó không có BOM/tồn kho lịch sử của dự án, nên chỉ dùng để so sánh phương pháp dự báo, không dùng để đánh giá gợi ý nhập nguyên liệu thực tế.

## Audit Dev Container — 2026-12-08

- Chạy `npm run forecast:audit --workspace=backend` trong Dev Container trên `crispy_bite_dev` mới tạo. Kết quả chỉ đọc: 0 đơn, 0 dòng món, 0 ngày có đơn hoàn tất, 0 món có bán, 0 dòng trả/hủy; 0 đơn mã `SYN-`.
- Database này chưa có dữ liệu bán thật, nên chưa thể dùng để huấn luyện hoặc đánh giá trên doanh số của dự án. Không suy ra trạng thái của database khác từ kết quả này. Bước kiểm kê nguồn thật vẫn chờ kết nối và lịch sử bán được người dùng cung cấp.

## Baseline tái lập trên Mendeley — 2026-12-09

- `mendeley-panel.ts` chỉ đọc ngày và 7 cột mục tiêu từ CSV version 1, kiểm ngày trùng/thiếu, số phần âm hoặc không nguyên, đủ 311 ngày liên tục. Script `forecast:external:baselines` kiểm SHA-256 trước khi chạy, ghi DOI, giấy phép và nguồn `external_mendeley` trong kết quả; README nêu lệnh tái lập.
- 311 ngày từ 2015-01-01 tới 2015-11-07 tạo 32 origin development và 8 origin test cuối, mỗi origin dự báo 7 ngày cho 7 món. Mỗi baseline có 1.568 quan sát development và 392 quan sát test. Cùng thứ tuần trước: WAPE development 0,351023, test 0,335298. Trung bình cùng thứ 4 tuần: WAPE development 0,277668, test 0,294654. Chọn baseline 4 tuần bằng development, test chỉ báo cáo.
- Baseline 4 tuần trên test dự báo thiếu tổng 1.238,25 phần và thừa 911,25 phần, bias −327 phần; các dự báo trung bình có thể là số lẻ. Đây là số liệu của nhà hàng tại Stuttgart, **không** phải Crispy Bite và không chứng minh hiệu năng nhập hàng. Chưa có ML hoặc khoảng 80% đã hiệu chỉnh.
- Dev Container: backend typecheck và build đạt; 6/6 test parser/backtest đạt; lệnh README chạy thành công với file CSV đã kiểm checksum. Bước sau đã xuất artifact từng fold/ngày/món cho cả ba model trong thí nghiệm ML.

## Thử nghiệm ML cố định trên cùng Mendeley — 2026-12-09

- Python 3.11 image ghim digest `sha256:7032841967d07aa3353905945dc186901c89b6b319c61425f4439f677a4a8a34`; scikit-learn 1.9.1 và mọi dependency cài trong `backend/forecast-ml/requirements.txt`. Random Forest 100 cây, max_depth 8, min_samples_leaf 4, random_state 20261209, một model global cho 7 món; huấn luyện lại tại mỗi origin bằng các nhãn trước origin. Feature: món và thứ trong tuần one-hot, chỉ số ngày, lượng bán cùng thứ tuần trước. Với horizon 1–7, lag 7 luôn thuộc quá khứ đã biết.
- Development 32 fold, test 8 fold, 392 quan sát test cho mỗi model. WAPE development: ML 0,296536, baseline 4 tuần 0,277668. WAPE test: ML 0,282196, baseline 4 tuần 0,294654 và baseline tuần trước 0,335298. ML tốt hơn baseline test 0,012458 điểm WAPE trên bộ dữ liệu ngoài, dù kém baseline trên development; cần giải thích sự bất ổn này trong báo cáo.
- Khoảng 80%: bán kính sai số tuyệt đối lấy quantile hữu hạn mẫu từ prediction development ngoài mẫu theo model/món/horizon, không hiệu chỉnh bằng test. Test coverage: ML 0,823980; baseline 4 tuần 0,801020; tuần trước 0,831633. Đây là coverage thực nghiệm trên 392 quan sát, không phải cam kết bao phủ cho Crispy Bite.
- `mendeley-ml-v1-predictions.csv` có 5.880 dòng dự báo development/test cho 3 model, lưu trong `.local-tools/forecast-results/` bị Git bỏ qua; JSON summary cùng thư mục. Docker build hiện chạy 5/5 test về checksum, nhãn dữ liệu mô phỏng, chống rò rỉ tương lai và không dùng test để hiệu chỉnh khoảng. **Không bật ML trong API/gợi ý nhập** vì chưa có doanh số thật của dự án để đánh giá điều kiện chọn model.

## Demo Docker với đơn SYN- — 2026-12-09

- Tạo `crispy_bite_forecast_demo` trong MySQL của Dev Container, độc lập với `crispy_bite_dev` và `_test`; áp dụng 36 migration. Seed đã tạo 3.344 đơn hoàn tất, 21 đơn hủy, 14 dòng trả; audit xác nhận 3.365/3.365 đơn có tiền tố `SYN-`, 224 ngày/7 món. Rerun seed báo `alreadySeeded: true`; dev vẫn 0 đơn.
- Export 1.568 dòng panel cuối và 28 snapshot theo mốc, trừ trả hàng chỉ khi đã biết tại origin. Python chạy cùng 20 fold development và 8 fold test cho hai baseline và một Random Forest cố định. WAPE test mô phỏng: tuần trước 0,592742; trung bình 4 tuần 0,439264; ML 0,424502. ML có WAPE development 0,445894 và coverage khoảng 80% trên test 0,808673. Đây là hiệu năng của quy luật do script sinh, không phải doanh số thực.
- ML vượt baseline tốt nhất trên test mô phỏng nên được chọn **chỉ cho kịch bản phát lại**. 49 dự báo từ 2026-12-01 đến 2026-12-07 được quy đổi thành 7 gợi ý nguyên liệu bằng công thức và tồn kho mô phỏng, lead time giả định 2 ngày; không có phiếu nhập được tạo. Cảnh báo còn thiếu dữ liệu hàng đang về. Các ngày dự báo này đã qua so với ngày hiện tại 2026-12-09; không trình bày là 7 ngày tới hôm nay.
- `scripts/run-forecast-devcontainer-demo.ps1` tái lập toàn bộ luồng và lưu artifact trong `.local-tools/forecast-results/` bị Git bỏ qua. Backend typecheck, build, 12/12 test forecasting, 5/5 test Python đạt; script một lệnh chạy lại thành công, không nhân đôi đơn. API/UI của ứng dụng vẫn chưa hiển thị dự báo.
