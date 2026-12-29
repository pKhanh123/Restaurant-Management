# Nghiệm thu liên thông (24/12/2026)

## Phạm vi và dữ liệu an toàn
- Nhánh local `codex/portable-operational-ui-20261215`, HEAD gốc `a89fa3f`. Các thay đổi nghiệp vụ nằm ở working tree, không phải một commit đã push hoặc một bản đã triển khai.
- Không seed, migrate, sửa tồn, thu/hoàn tiền hay sửa lịch sử trên database Windows cổng 3307. Chỉ thao tác với bộ dữ liệu QA cách ly; thông tin xác thực QA không nằm trong repo.
- Ba file thay đổi có từ trước (`TASKS.md`, test KDS `e2e/ui-consistency.spec.ts`, test lịch `backend/test/employee-schedules/employee-schedule-resignation.api.spec.ts`) không thuộc bản sửa liên thông.

## Phân định nghiệp vụ
- *Bán hàng:* thực thu = tổng giao dịch thanh toán thành công; cọc áp dụng là tín dụng phân bổ riêng, không là lần thu mới. Chi hoàn = số thực hoàn, không lấy số tiền “cần hoàn”. Tiền trong két chỉ gồm các phiếu thuộc đúng tài khoản tiền mặt và phiên.
- *Trả hàng:* hóa đơn/phiếu chi mở phiếu trả theo `OrderReturn.id`. Phiếu trả → hóa đơn bằng `orderId`; xác nhận phiếu chi bằng `sourceType + sourceKey`, đối chiếu `sourceTransactionId` nếu có. Không ghép theo mã ghi tay. Kho hiển thị bút toán loại `SALES_RETURN` gắn đúng `orderReturnId`; Admin xem nguyên liệu/đơn vị, Thu ngân chỉ xem số bút toán đã ghi. Không tự tạo lại chứng từ thiếu khi đọc.
- *Chặn hoàn quá mức:* khóa dòng đơn trong transaction; tính tổng `OrderPaymentTransaction.SUCCESS` cộng `APPLY_TO_BILL.SUCCESS` thuộc cùng đơn và đúng đặt bàn, trừ các lần hoàn đã hoàn tất. Không tính giao dịch chờ xác nhận hay cộng cọc thu ban đầu. Bản ghi trước kích hoạt sổ quỹ không có chứng từ: hiển thị “chưa xác minh”, giữ quy trình cũ để nhân viên kiểm tra giấy tờ. Từ khi sổ quỹ hoạt động, không có chứng từ tương ứng thì hạn hoàn dương bị chặn. Trạng thái `PAID` không thay thế chứng từ.
- *Cảnh báo lịch sử:* nếu số đã hoàn > số có chứng từ, hiển thị trên hóa đơn và đối soát cả ngày lập đơn lẫn ngày phát sinh trả. Không tạo phiếu bù.
- *Ranh giới kho:* bút toán hoàn nguyên liệu không chứng minh món thành phẩm đã được giữ ở thời điểm bán. Khi ai đó bật/tắt `trackStock` sau bán, luồng cũ vẫn dựa vào cờ hiện tại để tăng tồn **thành phẩm**. Cần bổ sung lịch sử giữ/xuất/đảo thành phẩm per-line cho giao dịch mới trước khi tự sửa lịch sử. Hàng chưa có chứng từ phải đối soát thủ công; không dùng BOM hiện tại để suy ra số liệu cũ.

## Đối chiếu bằng chứng
- P0-1 baseline trên HTTP/API thật với fixture cách ly: đơn POS 216.000 ₫, KDS chỉ nhận sau thanh toán, hóa đơn ↔ phiếu đúng ID; két đầu 100.000 ₫, sau thu 316.000 ₫, chốt không lệch, đối soát 216.000 ₫; yêu cầu thu lần nữa bị từ chối HTTP 409.
- Hai ca kiểm API tập trung: `backend/test/orders/sales-return.api.spec.ts`, `backend/test/cashbook/sales-reconciliation.api.spec.ts`; ca giao diện điều hướng: `e2e/cashbook-linked-documents.spec.ts`. Khi thử lại: dùng DB loopback riêng đã đối chiếu `@@port`, `@@datadir` và `DATABASE()`; giữ `TEST_DATABASE_URL`/URL app QA tách khỏi môi trường sử dụng, không chạy seed trên dữ liệu người dùng.
- Các kết quả mới được ghi tiếp sau khi QA trả số ca thực tế. Không suy diễn “đã chạy toàn bộ CI” từ các ca mục tiêu.

### API và kiểm tra local đã thực hiện
- Hai cổng demo cũ trên chính máy Windows: GET `http://127.0.0.1:8081/` và `http://127.0.0.1:4000/health` đều từ chối kết nối. Không thể gọi code trong working tree là bản đang phục vụ ở hai địa chỉ đó.
- Hai file API trả hàng + đối soát: **17/17** trong một lượt, không retry. Lượt trước 15/16: fixture test gửi lại cùng yêu cầu chỉ dựng cờ PAID sau khi đã kích hoạt sổ quỹ, không có giao dịch tiền. Sửa tiền đề thành lần thu SUCCESS đúng số tiền, giữ nguyên hai kỳ vọng HTTP 201/ID trùng nhau và duy nhất một bộ chứng từ. Ca ngược thiếu tiền thực nhận trả 409 và không tạo phiếu hay biến động nguyên liệu.
- Luồng đặt bàn: suite API vận hành **16/16**; 4 ca mới tái hiện lỗi trước sửa. Hai file kiểm thử frontend liên quan **4/4**, kiểm tra kiểu frontend đạt ở lượt riêng. Không cộng trùng số test giữa những lần chạy.
- P0-4: bộ kiểm service bằng mock 5/5 và frontend 4/4. Dữ liệu truy vết đọc theo FK của đơn/phiếu trả; khách/bếp/thu ngân không được xem chi tiết giá vốn. Invoice đã gắn panel thu gọn theo đúng ID. Không dùng các kết quả mock này thay cho kiểm thử API và trình duyệt thật.
- Snapshot tích hợp: TypeScript backend và frontend đạt; Expo web export thành công. Playwright trên giao diện/dữ liệu API giả lập **8/8**; kết quả này kiểm tra thao tác điều hướng, không thay cho đối soát MySQL thật.
- Trình duyệt Chromium **thật** với backend build + MySQL QA: cả desktop và 393 px **2/2** ở vòng hóa đơn 108.000 ₫ → trả 54.000 ₫ → phiếu chi → phiếu trả → hóa đơn. Hàng mẫu từ 10 → 8 sau bán → 9 sau hoàn một phần, một bút toán hoàn; gửi lại cùng yêu cầu không thêm phiếu. Két đầu 100.000 + thu 108.000 − chi 54.000 = 154.000 ₫. KDS/Thu ngân với trình duyệt và API thật đạt **4/4**.

### Kết quả cuối của bản tích hợp (không cộng các lượt baseline)
- **10/10 Playwright trên Chromium với API + MySQL thật**, ở desktop và 393 px: 2 ca truy vết Bếp, 2 ca truy vết hóa đơn của Thu ngân, 2 ca hóa đơn–phiếu trả–phiếu chi, 2 ca đối soát hóa đơn 500.000 ₫ (200.000 ₫ cọc chuyển khoản + 300.000 ₫ thu tiền mặt), 2 ca hóa đơn → đặt bàn → hóa đơn → phiếu cọc → đúng đặt bàn. Hai con số 2/2 và 4/4 ở trên là tập con của 10/10, không cộng thêm.
- **8/8 Playwright dùng API giả lập**, kiểm tra chi tiết nút/đường dẫn giữa các màn hình. **TypeScript 2/2 + Expo web export đạt**, các suite API mục tiêu nêu trên đạt. Baseline a89fa3f riêng trước sửa: 3/3 Chrome thật, trong đó chốt két chênh 0. Chưa chạy toàn bộ CI của repo trong lát cắt này.
- **Chưa nghiệm thu:** P1/P2 theo PLAN, realtime trên modal đã mở ở máy khác, luồng POS chọn lượt đặt nếu chưa chốt số thực thu với xác nhận của thu ngân, và lịch sử tồn thành phẩm khi đổi cách theo dõi kho. Không sửa dữ liệu cũ để che các khoảng trống này.

### P1: thống nhất giá vốn BOM giữa Kho và Bảng giá
- Chạy test trước trên snapshot của `a89fa3f`: 5/5 ca đỏ, tái hiện món thiếu BOM có biên lợi nhuận 100% trong API Kho. Sau sửa: **19/19** test backend mục tiêu (gồm 7 ca mock dịch vụ mới), **416/416** Vitest frontend trên snapshot và **10/10** frontend mục tiêu sau chỉnh kiểu test (không cộng trùng). TypeScript backend/frontend đều đạt.
- Không lấy giá vốn mặc định 0 của nguyên liệu làm căn cứ tính lãi. Chỉ hiển thị 0đ nếu BOM có giá từng nguyên liệu đã biết và chi phí một phần làm tròn về 0. Món theo dõi tồn thành phẩm chưa có BOM không tự suy giá vốn. CSV để ô trống cho giá vốn chưa biết, giữ số 0 có thật; Bảng giá loại món thiếu dữ liệu khỏi biên lợi nhuận trung bình.
- Bản vá áp vào thư mục local sau `git apply --check`; xác minh hai dòng DTO đặt bàn và trả hàng của P0 còn nguyên và `git diff --check` đạt trên phần thay đổi. Kiểm thử backend dùng mock, không chạm MySQL đang vận hành. Chưa push/merge và không phải kết quả toàn bộ CI.
- Expo web export đạt trên snapshot. Chrome headless với Playwright và **API giả lập**: **2/2** (1280 × 820 và 393 × 820), kiểm luồng Kho → Định lượng món → Bảng giá. Nhãn thiếu BOM không tràn chiều ngang; thành phẩm chưa định giá có nhãn riêng; 0đ đã xác định hiển thị số thật; biên lợi nhuận trung bình chỉ dùng 1/3 món có dữ liệu. Không có yêu cầu ghi API (trừ đăng nhập giả lập), không khởi động backend vận hành và không dùng MySQL.
