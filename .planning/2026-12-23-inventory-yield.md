# Định lượng, tỷ lệ thu hồi và hao hụt kho

## Quy tắc vận hành

Kho nguyên liệu theo dõi **lượng thô** theo đơn vị của nguyên liệu (g, kg, ml...). Trong BOM, `quantityRequired` là lượng **dùng được** để làm một suất; `yieldPercent` là tỷ lệ thu hồi sau sơ chế/chế biến. Lượng thô xuất cho một suất = `quantityRequired × 100 / yieldPercent`. Giá vốn BOM, xuất kho khi bán, ghi hỏng một món chưa bán và gợi ý nhập đều dùng lượng thô này.

Ví dụ: cần 100 g rau đã nhặt, thu hồi 80% thì xuất 125 g rau thô. Phần 25 g được bao gồm trong định lượng chuẩn, **không lập thêm phiếu hủy 25 g cho mỗi suất**.

Migration đặt `yieldPercent = 100` cho toàn bộ BOM cũ, nên lượng xuất kho không đổi. Nếu định lượng cũ đã ghi 125 g **thô**, khi đặt thu hồi 80% phải sửa `quantityRequired` thành 100 g **dùng được**. Chỉ đổi tỷ lệ mà giữ 125 g sẽ khiến hệ thống xuất 156,25 g.

## Hao hụt ngoài định mức

Nguyên liệu hỏng do nhiệt độ/độ ẩm, quá hạn hoặc đổ vỡ được ghi bằng **phiếu xuất hủy** với mã nguyên nhân, số lượng thô thực đo, ghi chú và người thực hiện. Phiếu chỉ trừ tồn kho khi hoàn thành. Hao hụt bếp cho phần món làm hỏng cũng là một giao dịch riêng; chỉ ghi khi đó là phần thực sự phát sinh thêm ngoài đơn đã xuất kho.

Mỗi phiếu xuất hủy có một nguyên nhân chung. Nếu các nguyên liệu hỏng vì những nguyên nhân khác nhau, lập các phiếu riêng để báo cáo theo nguyên nhân không bị sai.

Không tự trừ một tỷ lệ hao hụt bảo quản mỗi lần bán. Có thể dùng tỷ lệ quan sát được để dự báo và cảnh báo; tồn kho chỉ thay đổi khi có giao dịch thực tế hoặc kiểm kê được duyệt.

## Kiểm kê và đối chiếu

Tồn sổ = tồn đầu + nhập − xuất bán theo BOM − hao hụt đã ghi ± các giao dịch kho khác. `InventoryCheck` so tồn sổ với số đếm được và ghi chênh lệch vào `MANUAL_ADJUST` khi cân bằng phiếu. Chênh lệch chưa rõ nguyên nhân không được tự gắn nhãn hao hụt môi trường.

Báo cáo cuối ngày hiện tách `AUTO_DEDUCT` (xuất bán), `KITCHEN_WASTE` (hao hụt ghi nhận) và `MANUAL_ADJUST` (điều chỉnh gồm kiểm kê). Danh sách phiếu xuất hủy lọc được theo mã nguyên nhân; file CSV/XLSX có cột nguyên nhân. Lịch sử thay đổi BOM được lưu trong audit với định lượng và tỷ lệ trước/sau. Các giao dịch đơn bán đã lưu lượng thực xuất, nên đổi BOM không viết lại sổ kho cũ.

## Giới hạn hiện tại

Chưa có mô hình kho trung gian cho nguyên liệu đã sơ chế, tính tỷ lệ thu hồi theo từng lô, hay tự phân tích nguyên nhân từ chênh lệch kiểm kê. Vì vậy hãy giữ một nguyên liệu trong kho theo một cơ sở đo nhất quán và đối chiếu tỷ lệ thu hồi từ các lần cân thực tế trước khi cấu hình.
