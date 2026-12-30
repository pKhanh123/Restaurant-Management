# Quy tắc vòng đời đơn và phân quyền

## Xác nhận ngay sơ đồ POS (hoàn thiện cùng đợt seed mẫu)

- Đã thay nút dẫn sang Hóa đơn bằng form thanh toán ngay trong chi tiết đơn POS: phương thức, tài khoản nhận tiền và quote cọc, xác nhận theo tổng đang hiển thị. Giữ màn POS sau PAID và tự đưa đơn đủ điều kiện vào KDS. Không sửa trạng thái tiền bằng tay.
- Form khóa gửi trùng/đóng khi đang thu, chặn khi nhận sự kiện thay đổi hoặc lỗi cần tải lại; đọc snapshot mới trước khi thử lại. Tiền mặt vẫn cần ca két theo quy tắc chung.
- Kiểm chứng: frontend 469/469 và 4 ca form kiểm lại, Playwright POS/cọc/gọi thêm 8/8 desktop/mobile; thực tế bundle local thấy form ngay trong sơ đồ. Chi tiết và giới hạn ở [báo cáo seed + POS](2026-12-30-operational-sample-data/results.md).

## Đối chiếu bản đang chạy sau phản hồi không thấy nút

- local ready; chờ URL/app người dùng: trước khi xử lý, bundle mới chứa `pos-collect-saved-order` và `invoice-collect-dinein`, nhưng workspace không có backend/web chạy và DB dev chỉ có 44 migration. CI e420746 đã success. Chưa biết URL/app người dùng đang thử; đã hỏi để tránh kết luận nhầm nguồn.
- Đã triển khai local: backup có ACL riêng trong thư mục backup Codex, restore bản sao `_test` riêng trên 3321 và rehearsal 44→45 đạt; sau đó áp migration 45 vào 3306/crispy_bite_dev. Số bản ghi tất cả bảng nghiệp vụ giữ nguyên, 28 đơn; fingerprint OrderPaymentTransaction/CashVoucher/ReservationDepositTransaction/OrderReturn/Ingredient/MenuItem và số tiền/trạng thái Order trước/sau giống nhau. Không reset/seed hoặc tạo/thu đơn trên dev.
- Đang phục vụ bundle hiện tại tại `http://127.0.0.1:4000`; hash HTML khớp file build, bundle có hai ID nút mới, health/GET bàn/hóa đơn/bếp đạt, socket Thu ngân/Bếp xác thực/kết nối được. API KDS trả 0 đơn; không có đơn tại bàn thường chưa thu thích hợp để mở form trên DB này, không tạo chứng từ giả cho smoke. Chưa xác minh được bản người dùng đang mở, không dùng kết quả này thay cho đối chiếu URL đó.
- Runtime chẩn đoán chỉ bind loopback, chưa bật bộ quét tự hủy để không thay trạng thái đơn mẫu cũ khi kiểm tra. Helper/log/JSON kết quả nằm trong `.local-tools/consistency-test/runtime-*` (Git ignore), process ID ở `runtime-server-pid.txt`; MySQL fixture 3321 đã tắt, backend local 4000 được giữ chạy. Native thật chưa kiểm.

## Thu tiền sau tạo đơn và nhãn gửi bếp (phản hồi tiếp theo)

- Trạng thái: complete (local; CI theo commit). Tái hiện từ code: chi tiết đơn POS không có nút thu; Hóa đơn loại nhầm đơn tại bàn không có reservation; nút tạo đơn luôn ghi gửi bếp dù đơn chờ trả trước chưa vào bếp.
- Nghiệm thu: chi tiết POS dẫn tới form thu đúng hóa đơn; đơn tại bàn thường thu được ở Hóa đơn và chuyển PAID theo API, tự xuất hiện KDS; vẫn chặn quyền Bếp và luồng khách cần đối soát; nhãn tạo/thu/gửi bếp thể hiện đúng thời điểm. Không cho sửa trạng thái tiền bằng tay.
- Đã sửa: helper `canCollectSavedOrder` dùng chung POS/Bàn/Hóa đơn, giữ quyền và luồng xác nhận khách QR; POS dẫn Thu tiền tới form hiện có của đúng hóa đơn. Nhãn và hướng dẫn phân biệt lưu đơn, thu tiền và tự gửi bếp; đơn bổ sung/giao vẫn gửi ngay. Không có toggle ghi PAID trực tiếp, không đổi backend hoặc migration.
- Kiểm chứng: frontend 117 tệp/465 ca; `npm run typecheck:frontend`, `npm run build:frontend`, lint frontend đạt (0 lỗi/12 cảnh báo cũ). Playwright `pos-saved-order-payment`, `staff-booking-checkout`, `table-addons` 8/8 trên desktop/mobile, MySQL test riêng 3321; đơn thường không reservation mở lại từ bàn POS thu thành công, API PAID, tổng còn thu 0 và KDS chỉ nhận sau thu. Ảnh giữ trong `.local-tools/consistency-test/saved-payment-screenshots/`, log `saved-payment-*.log` (Git ignore). Chưa biết URL/bundle đang mở của người dùng, chưa kiểm native vật lý; DB dev/vận hành giữ nguyên.

## Gọi thêm cùng lượt dùng bàn (30/12/2026)

- Mục tiêu: Thu ngân/Admin tạo đơn bổ sung từ bàn đang phục vụ khi đơn gốc đã vào bếp hoặc đã thu tiền; giữ nguyên món, tiền và chứng từ đơn cũ.
- Nghiệm thu: liên kết đơn gốc và lượt dùng bàn; bếp chỉ nhận món mới; tổng hợp đã thanh toán/còn phải thu; thu từng đơn; không trả bàn khi còn đơn; không dùng liên kết từ lượt khách cũ; retry không tạo trùng; chuyển cả bàn giữ liên kết.
- Trạng thái: complete (local); CI theo commit được push trên nhánh `codex/portable-operational-ui-20261215`.
- Đã triển khai: `parentOrderId` + session hiện hữu; kiểm tra quyền, bàn/lượt/đơn gốc dưới khóa bàn rồi khóa đơn; kế thừa khách/lượt đặt; đơn bổ sung UNPAID được vào bếp riêng. Retry cùng nội dung trả cùng hóa đơn cả khi bàn đã trả/ngừng hoạt động hoặc món ngừng bán; không gửi bếp/giữ kho lần hai. Không mở rộng quyền duyệt trả sau cho các đơn gốc thông thường.
- Sơ đồ Bàn và POS có tổng lượt, chọn từng hóa đơn, Gọi thêm và xác nhận dùng giỏ nháp. Hóa đơn đã thu/đã phục vụ còn xem được đến lúc trả bàn. Tổng tiền đọc snapshot, dùng giao dịch thu/cọc đã áp/hoàn; cảnh báo hóa đơn PAID thiếu chứng từ; cọc còn có thể áp được tính một lần theo lượt đặt và hiển thị ước tính riêng. Chuyển cả bàn mang theo hóa đơn đã phục vụ; chặn chuyển riêng đơn liên kết. Đã sửa nhãn tiến độ tràn màn di động.
- Migration `20261230120000_linked_table_addons`: thêm FK/index parent, tái sử dụng ba cột session lịch sử. Do ứng dụng cũ không duy trì session khi trả bàn, migration đổi token của lượt đang phục vụ và chỉ gắn đơn còn hoạt động. Không đoán lượt của hóa đơn COMPLETED+PAID cũ; chúng vẫn ở Hóa đơn, không tự ghép vào lượt mới. Cần ngừng backend cũ khi migrate/chuyển sang backend mới; chưa áp migration này vào DB dev/vận hành trong đợt này.
- Kiểm chứng local: toàn backend 175 tệp/1.369 ca đạt trước bổ sung ca cọc; hồi quy cuối 6 tệp/34 ca (gọi thêm, bàn, chuyển hình thức, hóa đơn, cọc) đạt; gọi thêm cuối 9/9 gồm retry sau ngừng bán. Frontend 117 tệp/463 ca đạt. `npm run typecheck`, `npm run build`, `npm run lint` đạt (0 lỗi, 14 cảnh báo đã có). Playwright `table-addons`, `pos-workspace`, `order-fulfillment-edit` desktop/mobile 10/10; thêm xác nhận/hủy dùng giỏ nháp 2/2.
- Migration rehearsal: DB MySQL 8.4 test riêng cổng 3321, deploy 44 migration nền, tạo fixture chứa token cũ cùng hóa đơn đã thu và đơn đang mở, deploy migration thứ 45; xác nhận chỉ đơn đang mở vào token mới, hóa đơn/tiền cũ giữ nguyên, bàn trống xóa token. Không đọc/sửa doanh số vận hành; không thêm dependency. Chưa thử thiết bị native thật hoặc tải lớn.
- Bằng chứng local (Git ignore): `.local-tools/consistency-test/addon-*.log`, rehearsal `.local-tools/consistency-test/addon-migration-rehearsal.cjs`, ảnh nghiệm thu cuối trong `test-results/table-addons-*`. Log giữ cả các lượt lỗi fixture/assertion đã sửa; trace/ảnh lỗi tạm của Playwright bị lượt chạy sau thay thế, không coi là còn lưu. CI phải xanh trên chính commit bàn giao mới coi là xác minh từ xa.

Phạm vi: chỉnh hành vi trên nhánh local, không đổi enum, không sửa dữ liệu lịch sử. Các API vẫn trả hai trường độc lập: trạng thái phục vụ và trạng thái thanh toán.

## Hai trục, hai mốc

| Trục | Quy tắc |
| --- | --- |
| Phục vụ | PENDING (chờ bếp) → PREPARING (đang chế biến) → READY (sẵn sàng) → COMPLETED (đã phục vụ). CANCELLED là trạng thái kết thúc riêng. |
| Thanh toán | UNPAID (chưa thanh toán), WAITING_CONFIRMATION (đang đối soát), PAID (đã thanh toán), VOIDED (đã vô hiệu). Chỉ ghi paidAt khi thu/xác nhận thành công; không suy ra đã phục vụ. |
| Đóng bàn | Đơn đang phục vụ dù đã thu, hoặc đã phục vụ nhưng còn phải thu, vẫn giữ bàn. Khi không còn đơn hoạt động, tôn trọng khách đặt bàn đã check-in và trạng thái cần dọn. |
| Hủy/trả | Đơn đã phục vụ không quay ngược về chờ. Đơn đã hủy/vô hiệu không được thu tiền. Trả hàng đã thanh toán đi luồng trả hàng, không dùng hủy đơn để hoàn tiền. |

## Vai trò và điều kiện

| Vai trò | Hành động |
| --- | --- |
| Khách | Đặt tại bàn qua luồng QR hiện hành; khai báo chuyển khoản theo luồng đã có; không tự xác nhận thu tiền hoặc tiến độ bếp. Không mở rộng dữ liệu trả về từ QR. |
| Thu ngân | Tạo đơn thường, thu/đối soát thanh toán theo đúng luồng; không thay trạng thái chế biến qua quyền thu ngân. |
| Bếp | Đọc đơn đủ điều kiện, chỉ tiến tới bước phục vụ kế tiếp. Danh sách KDS và thao tác đều phải cùng xét điều kiện QR. |
| Admin | Có quyền vận hành/quản trị theo nghiệp vụ, nhưng không bỏ qua trạng thái kết thúc, điều kiện thanh toán hoặc điều kiện vào bếp. |

QR yêu cầu trả trước chỉ vào bếp sau khi xác nhận trả tiền hoặc cấp trả sau hợp lệ. Việc thu tiền không tự động báo món đã phục vụ; trạng thái tiền và trạng thái bếp cập nhật bằng các sự kiện đúng loại.

## Báo cáo

- Bán hàng cuối ngày: hóa đơn đã thanh toán, theo paidAt ngày kinh doanh Việt Nam, không tự suy diễn timestamp cũ còn thiếu. Giá trị hóa đơn không phải tiền thực nhận.
- Hàng hóa: số món đã phục vụ theo completedAt, có thể gồm món phục vụ trước khi thu.
- Thu chi: tiền thực ghi theo chứng từ/giao dịch. Không đổi quy tắc trả hàng trong đợt này.
- Không chuyển dữ liệu cũ sang trạng thái mới bằng suy đoán. Chưa hợp nhất với nhánh hủy một phần món hoặc nhánh khóa tài khoản.

## Cổng nghiệm thu

Đối chiếu hai thứ tự thu trước/phục vụ trước, QR trả trước/trả sau, trạng thái kết thúc, thu trùng, bàn còn hoạt động, và ba loại báo cáo. Chỉ báo xanh cho các bài đã chạy thành công trên schema thử nghiệm riêng.

- Playwright: 2/2 (Chromium desktop và viewport di động) trên MySQL thử nghiệm; đối chiếu luồng Thu ngân → KDS → bàn → báo cáo.
- Frontend: 343/343 ca Vitest. Backend: lượt hồi quy cuối 18/18 ca về trạng thái, QR và hủy; 142 ca báo cáo MySQL đã qua (gồm một ca chạy lại sau khi sửa fixture Windows).
- Cổng trước tích hợp: chạy lại luồng hủy một phần món và khóa tài khoản trên một nhánh thử nghiệm chung nếu có phê duyệt. Chưa chạy kiểm thử kết hợp ba nhánh.
