# So sánh mô hình dành cho bài tập
Admin → Báo cáo → Dự báo 7 ngày → **So sánh mô hình (mô phỏng)**. Đây là kết quả đã tính ngoại tuyến cho bộ SYN cố định, không phải dự báo doanh số thật. API chỉ đọc `GET /api/forecasting/synthetic-comparison` không chạy Python và không phụ thuộc vào DB bán hàng để tính số liệu. Chức năng xác thực phiên vẫn hoạt động như bình thường.

**Thử nghiệm.** Bảy món, 224 ngày, mốc cuối 30/11/2026 (giờ Việt Nam). Đầu ra là số phần bán ròng, không phải tiền doanh thu. So sánh Random Forest dùng chung cho các món với trung bình cùng thứ cách 7, 14, 21 và 28 ngày. Tám tuần kiểm định cuối theo thứ tự thời gian, mỗi tuần dự báo đủ bảy ngày cho bảy món; chỉ dùng lịch sử được biết tại từng mốc. WAPE gộp = tổng sai số tuyệt đối / tổng số phần thực tế mô phỏng; thấp hơn là tốt hơn. Baseline 43,93%, RF 42,45%; RF thắng 6/8 tuần nhưng giảm tương đối 3,36%, dưới ngưỡng minh họa 5%. Giữ baseline. 49 cặp dự báo cho 01–07/12/2026 không có nhãn thực tế, không dùng chúng để tính WAPE. Màn hình so sánh tách khỏi dự báo cùng thứ tuần trước và không cấp dữ liệu cho nhập hàng.

**Tái tạo.** Tạo bản xuất SYN bằng quy trình xuất dữ liệu mô phỏng hiện có của dự án. Bản xuất cần khớp dữ liệu bán ròng và 28 ảnh chụp theo thời điểm đã xác minh, không cần ID nội bộ trùng nhau. Cài đúng phiên bản trong `requirements.txt`, sau đó chạy từ thư mục này (hoặc dùng image Docker trong thư mục này với entrypoint Python, gắn tệp input read-only):

    python publish_synthetic_comparison.py /path/to/synthetic-model-panel.json > comparison.json

So sánh với `../src/modules/forecasting/synthetic-replay-v1.json` trước khi thay. Trình xuất từ chối dữ liệu không đúng bộ SYN v1; không chạy seed, sửa DB hay huấn luyện trên máy chủ API. Nội dung phát hành chỉ có SKU demo, tên mẫu, giá trị dự báo và chỉ số tổng hợp. Khi thay tập dữ liệu, phiên bản mô hình hoặc tiêu chuẩn chọn mô hình, phát hành phiên bản mới thay vì ghi đè ý nghĩa của v1.

## Quy trình thực hành 5 bước
**Nguồn duy nhất:** 224 ngày đã xác nhận mở bán trong bộ SYN (21/04–30/11/2026), 7 món, 1.568 lượt món/ngày, 3 lượt bán 0, 7.286 phần bán ròng. Có 28 ảnh chụp tại mốc chốt, trong đó 8 tuần cuối dùng để kiểm định: 392 lượt món/ngày, 1.984 phần thực tế mô phỏng. Mỗi tuần dùng lịch sử biết tới thời điểm chốt; số phần quan sát trong tuần chỉ làm nhãn đánh giá. WAPE của cách lấy cùng thứ tuần trước, trung bình cùng thứ 4 tuần và RF lần lượt 59,27%, 43,93% và 42,45%. MAE đo phần sai trung bình; bias là tổng dự báo trừ tổng thực tế; underforecast chỉ cộng phần dự báo thiếu. WAPE không xác định nếu tổng thực tế bằng 0. Kỳ phát lại 01–07/12/2026 không có nhãn doanh số.

`GET /api/forecasting/synthetic-workflow` chỉ dành cho Admin, không lưu cache, không phát sinh giao dịch. Gợi ý nhập chạy riêng với BOM, tồn, thời gian giao và lô SYN. Chỉ trừ số chưa nhận của lô đang vận chuyển có ETA trong kỳ; không tính lô nháp, quá ETA, đến sau hoặc chưa có ETA. Định lượng gộp theo kg trước hao hụt; gợi ý nhập và thiếu trước ngày hàng mới về có ý nghĩa khác nhau. Thao tác xem xét hoặc duyệt trong bài tập không tạo phiếu hay cam kết mua.

Bộ theo dõi mô phỏng chỉ ưu tiên Random Forest khi dữ liệu kiểm định đủ, có ít nhất 8 tuần, thắng từ 6 tuần và giảm WAPE tương đối ít nhất 5% so với baseline. Nếu RF thiếu hoặc không qua ngưỡng, giữ baseline đã xác minh; nếu baseline không dùng được thì chặn. Các trạng thái lỗi mô phỏng (thiếu dữ liệu, hết hàng, ngoại lệ ứng viên) không phải sự cố thật; không có tác vụ hoặc thông báo chạy nền. Không áp dụng kết quả bài tập vào API mua hàng đang vận hành.

Tái tạo phần lịch sử so sánh từ đúng tệp SYN đã chỉ định ở trên:

    python publish_synthetic_workflow.py /path/to/synthetic-model-panel.json > history.json

Đối chiếu `history.json` với `../src/modules/forecasting/synthetic-history-v1.json`. Artifact chỉ chứa SKU SYN và số liệu tổng hợp món/ngày, không có khóa nội bộ hay thông tin khách.
