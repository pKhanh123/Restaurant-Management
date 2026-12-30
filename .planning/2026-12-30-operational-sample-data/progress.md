# Nhật ký

- Đã hỏi và user xác nhận 100 mỗi nhóm.
- Đã kiểm tra git sạch trước khi bắt đầu; phần xác nhận ngay sơ đồ POS đang dở, chưa sửa code, giữ trong plan.
- Đã đọc schema, guard seed cũ và các dịch vụ tiền/kho/lương/hoa hồng; chuẩn bị generator bổ sung có prefix/idempotency.
- Generator đầu tiên đã tạo. Typecheck phát hiện 4 tên/schema chưa khớp (quan hệ CommissionEntry, Category.name không unique, minStock, PriceListType); sửa theo schema hiện tại trước khi chạy DB.
- Typecheck/build backend đạt; 4 ca guard/integration đạt trên DB test, kiểm 2 mẫu liên kết đủ tiền/kho/lương/hoa hồng, giữ bản ghi cũ và chạy lại không thay đổi. Đang rehearsal 100 mẫu trên bản sao backup local.
- Review bổ sung mở rộng count: dùng bảng lương riêng cho nhóm nhân viên mới, tránh sửa bảng lương đã chốt hoặc trùng kỳ nhân viên cũ.
- Đã bổ sung 100 ca két có thu/chi tiền mặt và chốt đúng expectedCash, dùng quỹ SYN riêng. Integration 2→2 replay→3 mở rộng đạt; tất cả dòng kho tự cân với tổng giao dịch.
- Form thanh toán trực tiếp tại POS đã triển khai (không chuyển sang Hóa đơn), có khóa gửi trùng, cọc, làm mới khi stale/lỗi. Frontend lượt đầu 468/469: fixture cọc thiếu nguồn nhân viên nên đúng ra bị chặn; bổ sung nguồn staff vào fixture, không nới điều kiện nghiệp vụ.
- Hai lỗi thao tác không thay dữ liệu: cú pháp brace đường dẫn không hợp lệ trong PowerShell, và anchor README không khớp khi patch; dùng đường dẫn/anchor đã đọc trực tiếp để sửa.
- Lint lượt đầu phát hiện biểu thức nullish không dùng trong generator và thiếu deps effect form POS; đổi sang if-create rõ ràng và deps sự kiện cụ thể. Frontend sau sửa fixture đã 469/469 đạt.
- Rehearsal bản cuối 100 mẫu + 100 ca két đạt trên clone. Đã tắt đúng process runtime local, backup lại có ACL riêng, seed dev 100/nhóm thành công; kiểm toàn bộ bản ghi cũ trên 81 bảng không thay/mất (chỉ cho phép metadata khởi tạo Sổ quỹ), số dư đầu kỳ cũ giữ nguyên. Kết quả: 110 hóa đơn, 700 phiếu quỹ, 100 ca két/100 dòng lương/200 bút toán hoa hồng và 100 cho các nhóm danh mục/chứng từ chính.
- Verify seed dev: tồn từng nguyên liệu khớp tổng ledger, đủ chứng từ thu/hoàn cho 100 hóa đơn, lương đã trả/còn nợ cân, 100 ca chốt không lệch, quỹ không âm; replay 100 không tạo hoặc đổi bản ghi. Runtime mới đã bật lại ở 127.0.0.1:4000, kiểm chỉ đọc thấy trực tiếp form xác nhận tại POS và 5 ticket KDS.
- Backend full 177 tệp/1.374 ca đạt; frontend 469/469, E2E trực tiếp POS+cọc+gọi thêm 8/8 desktop/mobile. UI audit dữ liệu đã qua 4 tab desktop, lượt đầu bảng bàn timeout vì tìm nhãn SYN trong màn đang hiển thị số bàn; đổi assertion sang testID của bàn mẫu lấy từ DB, không sửa dữ liệu/giao diện để làm test qua.
- UI audit lượt kế tiếp qua 5 tab desktop; tìm ô Kho bị timeout vì dựa vào nhánh giao diện legacy, trong khi runtime dùng InventoryCatalogScreen. Đã đọc đúng component và chuyển sang nhãn “Tìm mã hoặc tên hàng”; lưu ảnh trước tìm để chẩn đoán nếu còn lỗi.
- UI audit cuối 12/12 đạt trên desktop/mobile, 6 tab có dữ liệu mẫu. Hoàn thành báo cáo results.md; chuẩn bị review diff và commit/push hai phần seed và xác nhận ngay POS. Không sửa schema hoặc thêm dependency.
