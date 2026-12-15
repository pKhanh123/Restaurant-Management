# Crispy Bite — Task plan làm lại toàn bộ giao diện

- **Mốc mã đang xét:** `29530ee`, nhánh `codex/portable-crispy-bite-20261215`.
- **Trạng thái:** người dùng chọn A · Nhìn cùng lúc ngày 15/12/2026. Lát cắt POS + KDS trên nhánh local riêng; chưa triển khai các đợt sau.
- **Phạm vi:** toàn bộ mặt giao diện Crispy Bite (Expo, React Native, React Native Web); không viết lại API, Prisma, MySQL, xác thực, Socket.IO hay nghiệp vụ để đổi vẻ ngoài. Giữ nguyên nhánh đang dùng và dữ liệu; không push, merge hoặc triển khai nếu chưa được đồng ý riêng.

## 1. Vì sao không bắt đầu lại từ số 0

Repo đã có bộ token thật: `frontend/src/theme/`, `frontend/src/ui/`, màu đỏ gạch `#B42318`, nền giấy `#F4F3F0`, Inter cho nội dung và Barlow Condensed cho mã đơn/số bàn. Có `RoleTabs.tsx` phân workspace theo quyền và `RootNavigator.tsx` định tuyến đăng nhập, QR/đặt bàn và kiosk. Repo cũng có spec redesign và một lượt Taste cũ (`docs/taste-redesign/`, `scripts/taste-visual-smoke.cjs`). Không tái sử dụng ảnh baseline cũ như thể là bản hiện hành.

`POSScreen.tsx`, `KDSScreen.tsx` và `TableOrderScreen.tsx` lần lượt khoảng 736, 941 và 1.660 dòng tại mốc này. Đây là dấu hiệu bố cục và thao tác nghiệp vụ cùng nằm trong các màn lớn, **không phải** kết luận rằng độ dài làm giao diện xấu. Ứng viên ưu tiên là tách phần trình bày thành cụm có thể thử độc lập. Những phàn nàn cụ thể như “quá nhiều thẻ”, “chữ quá nhỏ” cần ảnh và tình huống đối chiếu trước khi ghi thành lỗi.

| Phương án | Lợi ích và đánh đổi |
|---|---|
| Chỉ chỉnh màu, bo góc, chữ | Ít công; không sửa cách tổ chức đơn, vé bếp, bảng vận hành hay ưu tiên thao tác. |
| Viết lại stack và toàn bộ repo | Tự do kiến trúc; tăng rủi ro cho QR, cập nhật thời gian thực, thanh toán và báo cáo. Loại khỏi phạm vi này. |
| **Làm lại trải nghiệm theo từng nhóm, giữ lõi** | Có chuẩn dùng chung và đo được từng luồng. Cần kỷ luật kiểm thử và duyệt thiết kế trước khi trải rộng. **Đề xuất chọn.** |

## 2. Hướng thiết kế đề xuất: công cụ vận hành QSR

- **Một lớp nền, hai mật độ.** POS/KDS ưu tiên thao tác và đọc nhanh; Admin ưu tiên bảng, lọc và truy xuất chứng từ; QR dùng cùng thương hiệu nhưng thoáng hơn, ưu tiên khách gọi món trên điện thoại. Không áp nguyên mẫu landing page vào phần vận hành.
- **Giữ nhận diện đỏ gạch**, dùng tiết chế cho hành động chính. Giữ màu trạng thái theo nghĩa và luôn kèm chữ hoặc icon; đừng dùng màu đỏ để biểu diễn mọi loại nổi bật. Giá, thời gian và mã phải dễ quét. Tiếng Việt ngắn, cùng một thuật ngữ xuyên suốt.
- **Bớt một tầng trang trí trước khi thêm một tầng mới:** không gradient/đổ bóng để ngăn khu vực nếu nhãn và đường phân cách đủ; không dãy thẻ giống nhau khi dữ liệu là bảng; không tagline chung chung hoặc số liệu trang trí. Ảnh món thật, ảnh được cấp quyền hoặc placeholder trung tính có chủ ý; không gắn ảnh chung cho món khác.
- **Không tráo trạng thái:** đơn có thể “Đã thanh toán · Chờ bếp” hoặc “Đã phục vụ · Chưa thanh toán”. Vé bếp ưu tiên số bàn/mã đơn, phút chờ, món và ghi chú. Mỗi vé chỉ nhấn hành động kế tiếp hợp lệ. Không thêm nút “gọi lại vé” vì thấy ở sản phẩm tham khảo nếu nghiệp vụ chưa có.
- **Phác bố cục (chưa phải mockup):**
  - **POS desktop:** thanh trên `Bán hàng | Bàn 12 | Đơn #124`. Trái là danh mục/tìm món và lưới món. Phải là vé hiện tại: món, số lượng, ghi chú, phí/thuế/giảm giá, tổng; một nút chính bám đáy. Trên điện thoại: nút `Giỏ · 3 món · 64.800 ₫` dẫn tới chi tiết, không ép hai cột.
  - **KDS:** hàng tiêu đề trạng thái có đếm vé; thẻ vé gồm `Bàn 12 · 4 phút`, danh sách món với số phần trước tên, ghi chú dễ thấy và nút đổi sang bước kế tiếp. Hết món/lỗi đồng bộ không che nút chính.
  - **Admin:** thanh chức năng `Ngày | Hạng mục | Bộ lọc | Xuất XLSX` phía trên nội dung; tổng và bộ lọc giữ được ngữ cảnh khi đọc chi tiết. Nhật ký hiển thị hành động, tác nhân, đối tượng, thời điểm; lý do/mã mở khi cần.

## 3. Task plan và cổng qua từng đợt

### Phase 1: Đo bản hiện tại và duyệt hướng
**Status:** in_progress
- [x] Rà cấu trúc, token, vai trò và tài liệu redesign cũ; đối chiếu nguồn tham khảo.
- [x] Chụp baseline bốn cỡ 390/768/1024/1440 px, thêm 320 px cho nội dung co lại; ưu tiên POS tạo đơn và KDS nhận vé. Dùng seed sạch, không thao tác lên bản người dùng đang test. Kiểm tra cả trường hợp thẻ đông, tên dài và ghi chú dài, không chỉ màn trống.
- [ ] Đếm thao tác và đo trung vị từ ít nhất ba lần của cùng kịch bản: chọn bàn → thêm hai món/ghi chú → gửi bếp; từ nhận vé → chuyển bước; và lọc/xuất báo cáo. Ghi cùng dữ liệu, kích cỡ, người thực hiện. Các mục tiêu “nhanh hơn” chỉ được kết luận sau đo.
- [x] Duyệt hướng QSR ở trên và hai khung POS/KDS (desktop/tablet; một bản mobile POS). Chưa mở rộng nếu người dùng chưa đồng ý hướng.

### Phase 2: Hệ thống UI và lát cắt POS + KDS
**Status:** in_progress
- [ ] P0: chốt token màu, trạng thái, typography số, khoảng cách, focus, mật độ hàng dữ liệu và kích cỡ thao tác. Một owner cho mỗi variant; tận dụng `Button`, `Field`, `ScreenHeader`, `StatusBadge`, `Surface`; thêm chỉ khi mẫu lặp thực sự.
- [ ] P0: tách phần trình bày như dòng món trong vé, ô số lượng, nhóm tổng tiền và vé bếp khỏi hook/context hiện tại theo từng diff nhỏ, giữ testID và hợp đồng sự kiện khi có thể.
- [ ] P0: làm lát cắt chạy thật trên sandbox: đăng nhập Thu ngân → POS → KDS → phục vụ; chạy pay-first/serve-first, hủy 2/5, người thay ca, khóa phiên, mất/kết nối lại mạng. Tách thông báo danh sách đang tải, không có đơn, lỗi và dữ liệu cũ chưa đồng bộ.
- [ ] Qua cổng khi người dùng duyệt hình và thao tác, luồng không thêm bước vô ích, E2E hiện hữu không thất bại, thao tác chính vẫn dùng được bằng bàn phím/chạm, không có lỗi P0.

### Phase 3: Mở rộng luồng vận hành và các màn công khai
**Status:** pending
- [ ] P0: Bàn, đặt bàn nhân viên, đơn/hóa đơn, trả hàng và sổ quỹ. Giữ trạng thái bàn, số tiền, xác nhận hủy/thu, phạm vi role và lịch sử; desktop có cột dễ đối chiếu, tablet thao tác được bằng chạm.
- [ ] P0: QR thực đơn, tùy chọn, giỏ, đặt bàn công khai/QR trả trước, theo dõi đơn; ưu tiên 320–430 px, giá và tổng rõ, chống trùng thao tác theo cơ chế hiện hành. Giữ liên kết sâu và QR cũ.
- [ ] P1: đăng nhập, thanh điều hướng theo vai trò, kiosk chấm công. Đăng nhập và kiosk có một tác vụ chính; không phô tab mà role không dùng.

### Phase 4: Quản trị và dữ liệu dày
**Status:** pending
- [ ] P0: báo cáo cuối ngày, 5 hạng mục XLSX, in/PDF và Nhật ký. Bộ lọc/Ngày/Phạm vi/Thao tác xuất ở một khu dễ tìm; số và đơn vị canh đúng. Dữ liệu trên UI và tệp xuất dùng cùng bộ lọc, cùng ý nghĩa và giờ Việt Nam; tách hóa đơn/món phục vụ/dòng tiền.
- [ ] P1: menu, bảng giá, ưu đãi, kho/nhập/kiểm/hủy, nhà cung cấp, khách hàng, nhân viên/lịch/công-lương. Lập bảng kiểm tới từng workspace/tab con; chuẩn hóa list/detail/form, trạng thái rỗng/lỗi/quyền, modal/confirm, bulk action. Không thêm chức năng chỉ để lấp màn hình.
- [ ] P1: khu dự báo 7 ngày giữ nhãn mô phỏng/chỉ đọc và phân quyền; không mở báo cáo đang khóa, không nối nguồn thật hoặc tạo phiếu nhập chỉ vì đổi UI.

### Phase 5: Kiểm thử hệ thống và bàn giao
**Status:** pending
- [ ] `npm run typecheck`, lint, frontend Vitest, build Expo web; backend suites liên quan auth, orders, KDS/QR, báo cáo. Playwright: account-lock, order-state-axes, pos-partial-cancel, QR, reports-audit-browser và UI consistency; bổ sung screenshot regression có cỡ màn rõ. Nếu nền cũ đỏ, ghi baseline và chặn lỗi mới; không tắt test để làm xanh.
- [ ] WCAG 2.2 AA cho web: contrast chữ thường ≥4,5:1 và chữ lớn ≥3:1 theo chuẩn; focus nhìn thấy không bị che; lỗi không chỉ dùng màu; kiểm tra Tab/Shift+Tab, Escape, trả focus, đọc nhãn/role. Vùng chạm chính POS/KDS chọn chuẩn nội bộ khoảng 44–48 dp; kiểm thử web theo tiêu chí WCAG và các ngoại lệ đúng phạm vi. Kiểm tra phóng to/reflow và bảng cuộn có chủ ý, không cuộn ngang toàn trang.
- [ ] Thiết bị thật nếu có: tablet/Android có cảm ứng cho POS/KDS, màn bếp ở khoảng cách thao tác, điện thoại QR. iOS/thiết bị chưa kiểm ghi rõ, không gọi viewport giả lập là chứng nhận native.
- [ ] Đo lại luồng baseline và theo dõi bundle/render; đề xuất không tăng thời gian thao tác trung vị và không phát sinh lỗi nghiệp vụ. Nếu chậm, ghi chỗ chậm và so lại trên cùng dữ liệu. Chốt ảnh trước/sau và hướng dẫn thay thế/rollback theo từng commit. Giữ mục chưa đạt ở trạng thái chờ, không merge/push tự động.

## Nguồn và cách áp dụng

- [Taste Skill – repo nguồn](https://github.com/Leonxlnx/taste-skill): dùng nguyên tắc tránh UI rập khuôn và kiểm trực tiếp trong trình duyệt; không bê hero, hiệu ứng hoặc quy tắc landing page sang KDS.
- [Square KDS: Complete and recall orders](https://squareup.com/help/us/en/article/8171-complete-orders-with-square-kds): tham khảo phân cấp vé và ưu tiên thao tác, không sao chép màu và không suy diễn luồng của Crispy Bite.
- [IBM Carbon: Data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines): phân biệt toolbar toàn bảng, tác vụ cấp hàng và bulk action, không cài Carbon vào Expo.
- [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) và [React Native Accessibility](https://reactnative.dev/docs/accessibility): tiêu chí và API hỗ trợ; đánh giá web/native riêng.
- Nội bộ: [spec thiết kế cũ](../docs/superpowers/specs/2026-09-10-crispy-bite-ui-redesign-design.md), [visual smoke trước đây](../docs/taste-redesign/README.md), `frontend/src/navigation/`, `frontend/src/theme/`, `frontend/src/ui/` và `e2e/`. Không tải hoặc chạy script từ Internet để lập kế hoạch này.

## Next Step

Xem bản A đang chạy và góp ý thao tác thực tế. Giữ lát cắt local cho tới khi duyệt trước khi chuyển sang Bàn và Đơn hàng.

## Bàn giao lát cắt A: 15/12/2026

- Người dùng chọn **A · Nhìn cùng lúc**. POS dùng menu và giỏ cùng khung trên màn rộng, một cột và nút Xem giỏ trên màn hẹp, tìm món có/không dấu. KDS ba cột ở màn rộng, lọc Chờ/Đang/Sẵn sàng ở màn hẹp; giờ chờ, số phần, ghi chú và nhãn thanh toán tách riêng. Command bar mới riêng cho Thu ngân/Bếp; Admin và QR giữ nguyên trình bày trong đợt này.
- Mở bản chạy thật, chỉ dữ liệu giả tại [localhost:4016/local-preview](http://127.0.0.1:4016/local-preview). Thu ngân tìm **Gà sốt tỏi**, thử ở bàn 54. Bếp có mẫu bàn 51/52/53 ở 3 cột. Dữ liệu preview riêng khỏi browser test và các bản 4000/4015. Không bấm nhầm các URL cũ khi duyệt.
- Playwright **12/12**: desktop và mobile viewport; responsive **320, 390, 768, 1024, 1440 px**; menu/giỏ, làn KDS, QR trả trước, thu trước/phục vụ trước, hủy một phần, giao ca và thu hồi phiên. Frontend Vitest **355/355**, TypeScript frontend/backend và build web đạt.
- Mốc ảnh trước đã chụp ở 390/768/1024/1440 trên dữ liệu giả với visual smoke; ở ảnh baseline Audit 768 px, dòng tổng bản ghi có thể tràn. Chưa sửa Audit ở lát cắt này; dành cho đợt màn Quản trị. Ảnh kiểm tra sau lấy ở sandbox browser; dữ liệu ảnh baseline và ảnh sau không hoàn toàn cùng bộ fixture nên không đo hiệu quả từ ảnh.
- Chưa có số liệu thời gian thao tác của người dùng thật hoặc test app native/thiết bị thật; chưa chứng nhận đáp ứng toàn bộ WCAG. Chưa chuyển sang Bàn/Đơn/QR hay các màn Quản trị khác; không push, merge hoặc triển khai.

### Tái chạy Playwright

Sau khi build backend/web và seed đúng schema MySQL giả `crispy_bite_dot_ui_a_browser_test`, cấu hình URL localhost, `PORT=4017`, `PLAYWRIGHT_UI_A_TEST=1`, `PLAYWRIGHT_INTEGRATION_TEST=1`, `PLAYWRIGHT_ACCOUNT_LOCK_TEST=1` và `PLAYWRIGHT_ORDER_FSM_TEST=1`. Chạy `playwright test e2e/ui-layout-a.spec.ts e2e/order-state-axes.spec.ts e2e/account-lock.spec.ts e2e/pos-partial-cancel.spec.ts e2e/qr-reservation-payment-flow.spec.ts --config design-plans/ui-a-playwright.config.ts`. Launcher từ chối schema/cổng khác; không dùng để triển khai.
