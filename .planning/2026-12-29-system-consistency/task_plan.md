# Hoàn thiện các phát hiện hệ thống

## Mục tiêu
Hoàn thành F01–F11 của [báo cáo](../2026-12-29-system-consistency-review.md), kiểm chứng, commit và push nhánh `codex/portable-operational-ui-20261215` tới **chỉ** repo `pKhanh123/Restaurant-Management`. User đã cho phép triển khai, commit và push. Ở lượt tiếp theo, user đã cho phép tiếp tục áp dụng migration và kiểm chứng vận hành; không force push/reset dữ liệu hoặc tự xác nhận nguồn kinh doanh chưa có bằng chứng.

## Quyết định
- Giữ chính sách VAT hiện tại của nhánh; yêu cầu triển khai không bao gồm đổi VAT hoặc nhập toàn bộ nhánh khác.
- Tận dụng service hoàn tiền, posting, audit và BOM có sẵn; dùng transaction, khóa, chống gửi lại.
- Ghi nhận xuất nguyên liệu một lần trước khi bắt đầu chế biến hoặc khi thu trước; thanh toán sau không xuất lần hai. Hủy món đã làm không tự hoàn hàng bán được.
- Không giả lập dữ liệu thật hoặc tuyên bố đánh giá ML/thử thiết bị native khi chưa thực hiện.
- Skill: Ponytail (nguồn upstream đã đọc), planning-with-files, code-review-expert, fixing-accessibility. Không thêm abstraction/dependency khi thư viện hiện có giải quyết được.

## Các đợt và nghiệm thu
| Đợt | Công việc | Nghiệm thu | Trạng thái |
|---|---|---|---|
| 0 | Kiểm tra lại phát hiện, caller/schema/tests; MySQL test riêng | Không chạm DB dev/demo, baseline rõ | complete |
| 1 | F01 xuất BOM; F03 quyết định kho khi hủy; F04 hết hạn | Đồng thời không vượt tồn, xuất một lần, không hoàn món bỏ, hạn đúng loại đơn | complete (integration và hồi quy kho/hủy đạt) |
| 2 | F02 hủy/hoàn đơn trả trước; F06 thống nhất UI/API | Hoàn có chứng từ một lần, cập nhật trạng thái/bếp/bàn/kho | complete (API/UI, replay, báo cáo và Playwright đạt) |
| 3 | F05 IP tin cậy; F07 tài khoản | Không tin header client; tạo/đổi mật khẩu/vai trò có quyền và thu hồi phiên | complete (integration và Playwright desktop/mobile đạt) |
| 4 | F08 kết nối nguồn dự báo/kế hoạch mua | Chỉ dùng dữ liệu vận hành có nguồn và ngày đã xác nhận; đủ nguồn thì ra kế hoạch, thiếu thì chỉ rõ | complete (nguồn xác nhận thủ công, baseline 4 tuần; chưa đánh giá hiệu năng thực) |
| 5 | F09 xuất native; F10 lỗi form | Dùng Expo file/sharing/print hiện có; kiểm test native mocks và liên kết aria | complete (native mocks/HTML/aria đạt; chưa thử thiết bị) |
| 6 | F11 tài liệu, rà Ponytail, hồi quy, CI và phát hành Git | Typecheck/lint/tests/build/E2E phù hợp, commit và push URL đơn, kiểm CI | complete (local); commit/push và CI được xác minh sau khi ghi mốc này |
| 7 | Nâng schema DB local, khởi động bản mới, kiểm kê nguồn thật và native | Backup riêng; deploy các migration thiếu theo thứ tự, 44 migration và không mất bản ghi; API đọc hoạt động; phân biệt seed/bán thật; kiểm native trên môi trường có sẵn | partial: migration và 7 API đọc đạt; user xác nhận dữ liệu thử, chưa có nguồn thật; bundle Android đạt, tương tác native blocked do automatic review từ chối Metro |

## Giới hạn phải ghi cuối
- Dữ liệu doanh số thật và thiết bị native có thể không sẵn có: hoàn thiện đường kết nối và kiểm bằng fixture tách biệt; báo chính xác phần chưa kiểm thực tế.
- Ba migration mới cùng 5 migration nền đã áp dụng vào DB local 3306/crispy_bite_dev sau backup và rehearsal phục hồi. Không suy rộng kết quả này sang môi trường production khác.
- CI phải được đọc sau push; kết quả local không thay thế CI từ xa.

## Lỗi và cách xử lý
- Repo có hai push URL trên mỗi remote: dùng URL GitHub chính xác khi push để không phát hành sang repo ngoài yêu cầu.
- MySQL binary không nhận data path Unicode và mặc định giải đường dẫn tương đối theo thư mục cài: tạo instance test ở đường dẫn ASCII `.codex/tmp`, loopback 3321. Không thay đổi MySQL dev.
- Test TypeScript mới thiếu annotation do DTO order cũ trả any: đã bổ sung kiểu fixture. Unit UI cần cập nhật mock cho tab tài khoản/luồng export mới.
