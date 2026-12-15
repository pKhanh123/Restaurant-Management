# Bàn giao Crispy Bite · 15/12/2026

## Phạm vi và điểm chốt
- Mốc trước thay đổi nghiệp vụ: `04bc1f5`. Nhánh local: `codex/operational-rules-20261215`.
- Trả bàn (`a336015`): thanh toán và phục vụ độc lập; POS giữ bàn đến khi Thu ngân/Admin trả bàn. Chờ dọn chặn đơn mới; kết thúc lượt đặt bàn và không cho mã QR cũ đọc/gọi món của lượt mới.
- Hoàn tiền (`a76e23c`): phân bổ giá trị món thực thu sau giảm giá và VAT hóa đơn; không hoàn phí giao hàng khi trả món. Chia phần lẻ ổn định, khóa theo đơn để tránh hoàn trùng/vượt số tiền thu, không sửa hóa đơn gốc. Hóa đơn hoặc khoản hoàn lịch sử không khớp cần đối soát thủ công.
- Chấm công (`ed1db7a`): ngày hiệu lực là ngày đầu tiên không mở ca mới theo giờ Việt Nam. Ngày làm việc cuối giữ quy ước bao gồm ngày đó trong dữ liệu cũ; ca mở hợp lệ qua nửa đêm vẫn chấm ra được. Khóa đăng nhập không bị thay đổi. Các ca đã bị cắt không tự khôi phục nếu dời ngày nghỉ.
- Chuẩn hóa nghiệm thu trạng thái bàn và báo cáo hoàn tiền: `8b861d5`, `be62322`.

## Giao diện
- Bỏ cột điều hướng cố định bên trái. Thanh điều hướng nằm trong bố cục; trên điện thoại ở dưới, cuộn ngang nếu không đủ chỗ. Nút **Ẩn/Hiện điều hướng** không đóng trang đang mở.
- Bộ lọc danh sách nhân viên mặc định đóng. Khi mở ở màn hình nhỏ, bộ lọc nằm trên bảng và cuộn trong vùng riêng; không đè lên hoặc ép bảng sang một bên.
- Các bài kiểm thử cũ được cập nhật theo đúng nhãn doanh thu và hai đường thêm món ở POS (thêm thẳng hoặc qua hộp tùy chọn); KDS đối chiếu món thực đặt và chế độ hiển thị thực tế.

## Kiểm thử
- Backend đầy đủ: **1.202/1.202**, 149 tệp. Frontend đầy đủ: **357/357**, 98 tệp.
- Playwright trọng điểm nghiệp vụ trước chỉnh giao diện: **6/6** trên Chromium desktop và viewport điện thoại. Đối soát doanh số/hoàn tiền: **20/20**. Không dùng dữ liệu thật.
- **Playwright: 58/58** trên Chromium desktop và viewport điện thoại. Bộ chính 52/52; 6 ca cần dữ liệu riêng (Layout A, xuất báo cáo/nhật ký, dự báo) đều đạt khi chạy trên fixture tương ứng. Kiểm tra panel: 6/6 trong bộ chính.

## Dùng ở máy khác
- Xem `PORTABLE_DEV.md`. Chỉ dùng database kiểm thử riêng cho các lệnh test và migrate, không dùng database đang vận hành nhà hàng.
- Đích GitHub dự kiến: `codex/portable-operational-ui-20261215`. Không ghép vào `main`, không triển khai hoặc đồng bộ repo cộng tác.
### Chạy lại và nghiệm thu thủ công
1. Cài đúng phiên bản Node trong `.nvmrc`, chạy `npm ci`, tạo cấu hình local theo `PORTABLE_DEV.md`. Cấu hình riêng `TEST_DATABASE_URL`; chỉ chạy `npm run prisma:migrate:test --workspace=backend` với schema thử.
2. Chạy `npm run typecheck`, `npm run test:backend`, `npm run test:frontend`, `npm run build`. Playwright chạy Chromium trên desktop và viewport điện thoại, không thay thế kiểm thử app native.
3. Admin: mở **Nhân viên → bộ lọc**, đóng lại; ẩn/hiện điều hướng ở nút cạnh đổi giao diện. Chuyển **Nhật ký → Sổ quỹ → Báo cáo**; nội dung không bị cột bên che. Thử ở 393, 1024 và 1440 px.
4. Thu ngân/Bếp: chọn đơn tại bàn, thu tiền và phục vụ xong; bàn vẫn có khách. Bấm **Trả bàn**, kiểm tra **Chờ dọn** và xác nhận dọn trước khi tạo đơn mới. Lượt QR trước không dùng lại được.
5. Hoàn một phần hóa đơn có voucher, so số tiền trên phiếu hoàn với Báo cáo và Sổ quỹ; tổng không vượt tiền thực thu. Chấm thử trước và đúng ngày nghỉ có hiệu lực theo giờ Việt Nam; ca qua đêm đã mở vẫn chấm ra được.
6. Chỉ ghép nhánh hoặc triển khai sau khi duyệt riêng. Nhánh portable không chạy workflow đồng bộ repo cộng tác.

## Bản sửa CI sau bàn giao
- Sửa hai lỗi ESLint chặn job `typecheck-and-test`: đổi generator tạo chỉ mục xuất Excel sang biểu thức hàm; đưa template SQL khóa tồn kho khi hủy một phần về cùng dòng với tag truy vấn. Không đổi truy vấn, dữ liệu xuất hay quy tắc nghiệp vụ.
- Lint backend/frontend không còn lỗi chặn (còn 10 cảnh báo cũ). Kiểm thử tập trung qua 15/15 ca: xuất báo cáo, hủy một phần tại POS và tác động lên nguồn dữ liệu dự báo.
- Push thường lại đúng nhánh portable; quy tắc CI, main và repo cộng tác không thay đổi. Kết quả chạy GitHub Actions xem trên nhánh đã push.
## Hai lỗi từ lượt rà chức năng bổ sung
- Chuyển bàn: kiểm tra bàn đích vẫn hoạt động sau khi khóa đồng thời hai bàn và trước khi cập nhật đơn. Nếu bàn đích đã ngừng hoạt động, trả 409, không đổi đơn hoặc trạng thái bàn.
- Dự báo: chỉ dùng ngày kinh doanh đã kết thúc theo giờ Việt Nam; chặn ngày đang bán hoặc tương lai trước khi truy vấn dữ liệu. Số 0 chỉ dành cho ngày đã xác minh mở bán, đã kết thúc và thực sự không bán món.
- Năm ca hồi quy mới đã được xác nhận trượt đúng lỗi trên mốc trước sửa. Không đổi API demo dự báo và không sử dụng dữ liệu nhà hàng.
- Kiểm thử sau sửa: 24/24 ca bàn/đơn, 29/29 ca module dự báo, 2/2 Playwright dự báo (desktop/viewport điện thoại). Kiểm tra kiểu và build backend đạt; lint không có lỗi chặn. Các bộ đầy đủ trước bản sửa đạt 1.202 backend, 357 frontend và 58 Playwright; không dùng kết quả đó để thay cho lượt chạy mới.
- Preview local mới dùng dữ liệu giả riêng; giữ nguyên preview cũ. Commit local, chưa push.

## Sửa vòng tiền, kho và giao diện sau rà soát 16:05
- **Voucher**: kiểm điều kiện và giữ lượt trong giao dịch sau khi chọn giá bán thật. Đơn 60.000đ không qua mức tối thiểu 80.000đ; giảm 10% là 6.000đ. Hủy tay hoặc tự hủy đơn chưa thu tiền hoàn lượt, giữ nguyên đơn đã thanh toán hay chờ đối soát.
- **QR**: mở hoặc mở lại mã chỉ xem số tiền; khách bấm “Tôi đã chuyển khoản” mới vào hàng chờ. So lại số tiền khi xác nhận, không khai báo hai lần và không ghi tiền chuyển khoản giả; nếu cọc đã đủ, vẫn tự thanh toán bằng cọc.
- **Chốt két**: tách giá trị hóa đơn khỏi thu/chi tiền mặt theo ngày Việt Nam. Chỉ tính khoản thực thu, cọc nhận tiền mặt thật tính một lần, không tính cấn cọc như một lượt thu mới. Không đổi giá trị hóa đơn/PDF.
- **Hoàn món**: chỉ hoàn nguyên liệu và giá vốn theo bút toán xuất gốc xác minh được. Đơn nhiều dòng hoặc lịch sử không quy được tới nguyên liệu vẫn có thể hoàn tiền, nhưng không tự cộng nguyên liệu theo công thức hiện tại; UI và nhật ký báo cần đối soát.
- **Giao diện hẹp**: nút Cấu hình/Lập phiếu của Sổ quỹ tự xuống hàng; danh sách Nhân viên và Lịch làm việc cuộn tới phân trang mà không bị thanh tab che. Ca kiểm tra 393×620, 393×720 và 1024×670.
- **Excel/CSV lịch ca**: dùng cùng giới hạn ngày làm việc với xếp lịch trực tiếp; ngày làm cuối được chấp nhận, ngày đầu tiên nghỉ bị từ chối.
- Bằng chứng độc lập: 50/50 ca voucher, hoàn món, quá hạn và báo cáo bán; 29/29 ca QR/đặt bàn và phân bổ tồn; 41/41 ca Sổ quỹ; 8/8 ca lịch Excel; 358/358 frontend. Backend/frontend typecheck và lint không lỗi chặn.
- Bản thử cũ không đổi. Toàn bộ dùng dữ liệu mẫu; không push, không triển khai.


### Kết quả hồi quy bản tích hợp
- Backend đầy đủ 1.219/1.219 ca (150 tệp); frontend đầy đủ 358/358 ca (99 tệp). Build và kiểm tra kiểu đạt; lint không có lỗi chặn.
- Playwright 68 ca riêng biệt đạt qua nhiều lượt trên Chromium desktop và cấu hình điện thoại: 59 ca đạt ở lượt chính, 3 ca QR mobile đạt sau khi chỉnh test chọn danh mục trước khi tìm món trong danh sách ảo, và 6 ca chạy riêng với bộ dữ liệu tương ứng. Cả 3 ca QR đã chạy lại trên cả desktop và mobile (6/6); không bỏ bớt xác nhận nghiệp vụ.
- Bản thử tổng hợp trên máy Windows: http://127.0.0.1:4027/local-preview (dữ liệu mẫu riêng).
