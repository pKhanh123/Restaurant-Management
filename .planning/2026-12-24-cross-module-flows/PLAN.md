# Kế hoạch đồng bộ nghiệp vụ Crispy Bite
Baseline: a89fa3f trên codex/portable-operational-ui-20261215, ngày 24/12/2026. Không push/merge/deploy. Không seed/migrate MySQL đang dùng trên máy Windows (3307).

## Tiêu chí chung
- Đi từ giao dịch thực tế đến chứng từ nguồn bằng loại + ID cố định; không đoán qua mã gõ tay, số tiền, thời gian, tên hoặc số điện thoại. Giữ phân quyền ở API và giao diện.
- Trạng thái món, tiền, bàn, cọc, tồn tách biệt. Không tạo chứng từ hoặc dịch chuyển tiền, kho do tra cứu; đối soát chỉ đọc. Dữ liệu lịch sử thiếu bằng chứng hiển thị “Chưa xác minh”, không mặc định bằng 0.
- Viết ca kiểm thử trước sửa, chạy với DB QA chuyên biệt. Tách kết quả test API, UI khớp API thật và UI dùng dữ liệu giả. Bộ hướng dẫn này không xác nhận bản đang phục vụ trên 8081 đã được nạp lại.
- Đối soát theo ngày Việt Nam. Phiếu thuộc ngày tiền thực phát sinh. Tổng hóa đơn theo ngày lập cập nhật đến hiện tại, không dùng thay cho biến động quỹ trong ngày.

|Ưu tiên|Luồng nghiệp vụ và căn cứ|Tiêu chí nghiệm thu / việc thực hiện|
|---|---|---|
|P0-1|POS → hóa đơn → phiếu thu → phiên két → đối soát. orders.service, cashbook-posting, sales-reconciliation, CashTracePanels đã có.|Dùng API tạo đơn và thu, đối chiếu 2 chiều. Cọc chuyển khoản 200k + tiền mặt 300k = hóa đơn 500k; đầu két 100k → đếm 400k. Áp cọc không tạo phiếu. KDS không xem chứng từ quỹ.|
|P0-2|Trả hàng → hóa đơn → chi hoàn → kho. OrderReturn.id = sourceTransactionId của SALES_RETURN_REFUND; inventoryTransaction.orderReturnId chỉ đúng phiếu có nhập lại nguyên liệu.|Mở đúng phiếu từ hóa đơn/phiếu chi và ngược lại; hiển thị món, lượng, tiền hoàn thực, giao dịch nguyên liệu có chứng từ; cảnh báo sai mức hoàn. Dữ liệu cũ/đa món không dựng lại BOM từ công thức hôm nay.|
|P0-3|Đặt bàn → bàn → đơn → cọc. Reservation.id, order.reservationId, reservationDepositTransaction định danh nguồn.|Đối chiếu đã nhận, đã hoàn, đã áp và còn lại. Thử cọc lớn hơn hóa đơn, hoàn một phần, không dùng trạng thái PAID làm số tiền.|
|P0-4|POS → KDS → kho. Tiêu chí tách trạng thái thu tiền và tiến độ bếp; AUTO_DEDUCT.orderId không cho phép suy ra phân bổ từng dòng trong đơn nhiều món.|Kiểm đúng đơn, mã món và phần sau hủy; yêu cầu lý do hủy/hỏng, chỉ hiện giao dịch kho đã xác minh; kiểm đơn thường, ngoại lệ Admin duyệt có lý do, QR thiếu kho; chưa làm thay đổi KDS trong phần truy vết.|
|P1-1|Thực đơn → BOM → kho → bảng giá. inventory.service tính giá vốn; price-list.service tính theo bảng giá; thiếu BOM hiện được xử lý khác nhau.|Cùng dùng “thiếu công thức/chưa tính được” thay vì lãi 100%; đối soát yield, 2 bảng giá, các món chịu ảnh hưởng khi đổi giá nguyên liệu. Không coi seed là định lượng thật.|
|P1-2|Nhập hàng → NCC → nợ → sổ quỹ. PURCHASE_RECEIPT_PAYMENT dẫn đến SupplierPayment.id, qua purchaseReceiptId; SUPPLIER_PAYMENT độc lập chỉ có NCC; PURCHASE_RETURN_REFUND dẫn tới PurchaseReturn.id.|Hiện nguồn đã xác minh, không tự phân bổ khoản trả chung tới một phiếu. Chi và đảo phiếu đúng ngày; số dư còn nợ theo chứng từ.|
|P1-3|Ưu đãi → POS → hóa đơn → báo cáo. Đơn lưu voucherId/code và tiền giảm, không đủ mọi điều khoản tại ngày bán.|Bổ sung snapshot điều khoản cho hóa đơn mới; với chứng từ cũ hiển thị “chưa lưu”. Thử đổi ngưỡng sau bán, hoàn một phần và hủy đơn chưa thu.|
|P1-4|Nhân viên → lịch/chấm công → lương → phiếu chi. PAYROLL_PAYMENT gắn installment/payment, qua dòng/kỳ lương; đảo bằng tham chiếu phiếu gốc.|Đối từng lần chi, sửa giờ công không viết lại bảng lương đã chốt. Quản lý lương và sổ quỹ cần quyền tương ứng; không lộ thông tin lương qua link.|
|P2-1|Khách → đặt bàn/đơn → trả hàng. Có customerId ở order/reservation; không ghép khách theo tên/SĐT.|Lịch sử theo ID, phân trang và kiểm quyền. Không hiển thị hồ sơ nội bộ ở QR.|
|P2-2|Báo cáo → chứng từ → nhật ký. sales/cashflow adapter có orderId, orderReturnId, cashVoucherId; giao diện báo cáo hiện văn bản. Nhật ký có targetType nhưng bộ lọc thiếu targetId.|Click số → các dòng tạo ra số → chứng từ → nhật ký targetType + targetId. Hai loại chứng từ trùng ID không được mở nhầm; quay lại giữ bộ lọc.|

## Thứ tự triển khai
1. Chạy lại luồng P0-1 độc lập trên bản build local, ghi rõ HTTP/API hay dữ liệu dựng trực tiếp.
2. P0-2 và P0-3 theo địa chỉ chứng từ thật; tiếp tục P0-4 sau khi số tiền và số tồn đối soát khớp. Không đoán ý nghĩa dữ liệu mơ hồ.
3. P1 theo từng nghiệp vụ, ưu tiên lỗi giá vốn/BOM rồi công nợ, ưu đãi và lương. P2 dựa trên mô hình phân quyền, phân trang đã thống nhất.
4. Chỉ đánh dấu đạt ở từng luồng có test + kết quả. Danh sách ưu tiên không đồng nghĩa đã triển khai.

## Việc chưa kiểm/chưa thay đổi sau lần rà mã
- Phiếu trả và hóa đơn khi mở lại đã đọc số mới từ API. Modal đang mở ở máy A chưa tự tải lại nếu máy B hoàn tiền; cần nghe order:returnCompleted theo orderId, hủy request cũ khi đổi chứng từ, không xóa nội dung đang điền và kiểm bằng hai phiên thật.
- Nghiệp vụ món thành phẩm khi trạng thái trackStock thay đổi sau ngày bán cần một lịch sử giữ/xuất/đảo theo từng dòng; không suy diễn từ việc có bút toán hoàn nguyên liệu.
- Đặt bàn hiện có liên kết đơn QR theo reservationId; nếu POS muốn gắn đơn mới vào lượt khách đã check-in, phải chọn rõ lượt đặt và xác thực FK, trạng thái & bàn ngay trong transaction. Không tự nhận cọc chỉ vì cùng số bàn.

Không bật tự gán đặt bàn ở POS cho đến khi cả màn thu tiền và API cùng xác thực số còn phải thu dưới khóa, xem [điều kiện an toàn cho POS](../../design-plans/2026-12-24-pos-booking-collection-guard.md).
