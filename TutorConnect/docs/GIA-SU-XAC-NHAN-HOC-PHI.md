# Gia sư xác nhận học phí thử nghiệm

Kênh **Chuyển khoản chờ gia sư xác nhận** có ở buổi học và khóa học trả phí. Đây là mô phỏng thủ công, không phải mã tài khoản ngân hàng, không có QR thu tiền, không truy vấn số dư, không tự chuyển tiền và không thay VNPAY Sandbox. Không đưa số tài khoản, thông tin thẻ hay dữ liệu ngân hàng thật vào bản demo.

## Cách trình diễn bằng hai phiên trình duyệt

1. Đăng nhập học viên/phụ huynh. Với buổi học, gia sư phải xác nhận yêu cầu có ngày giờ và học phí hợp lệ. Trong **Thanh toán → Buổi học có thể thanh toán → Mở thanh toán**, chọn **Chuyển khoản chờ gia sư xác nhận**. Với khóa học đã công bố, chọn kênh trên ở trang đăng ký khóa học.
2. Nhập mã tài khoản mô phỏng và đúng số tiền trên phiếu, rồi bấm **Báo đã chuyển (demo)**. Phiếu hiện **Chờ gia sư xác nhận**; chưa tính doanh thu buổi học và chưa mở giáo trình khóa học.
3. Ở phiên gia sư, mở **Học phí**. Chọn **Buổi học** hoặc **Khóa học**, tìm đúng mã phiếu và số tiền. Bấm **Đã nhận tiền → Xác nhận ghi nhận**, hoặc **Chưa nhận tiền**, chọn lý do và xác nhận. Tài khoản gia sư khác, học viên và quản trị viên không thể quyết định thay.
4. Học viên xem thông báo hoặc bấm **Cập nhật trạng thái**. Nếu chưa nhận, xem lý do và tạo phiếu mới khi vẫn đủ điều kiện. Nếu đã nhận, buổi học vào sổ **Doanh thu thử nghiệm**; buổi chưa hoàn thành vẫn ở diện chờ hoàn thành. Khóa học mở giáo trình và ghi nhận ở **Chuyển khoản khóa học**, không cộng vào sổ doanh thu buổi học.

Có thể hủy phiếu chưa gửi, nhưng không tự hủy hoặc đổi kênh khi gia sư đang xem phiếu. Với khóa học, hạn 15 phút áp dụng cho phiếu chưa báo; đã báo thì chờ gia sư xử lý. Không có hoàn tiền thật hoặc tự động.

## Cập nhật và kiểm thử

- Hai bảng bổ sung lưu thời điểm báo, thời điểm xử lý, tài khoản gia sư và lý do chưa nhận, tự tạo khi backend khởi động. Mã và số tiền giữ ở giao dịch gốc; gửi lại cùng quyết định không cộng doanh thu hai lần.
- Kênh chỉ có khi PAYMENT_MODE=demo. Phiếu cũ, mô phỏng thường và Sandbox không chuyển sang cơ chế mới.
- Từ v4.2: sao lưu, chép đè backend/src và frontend/src vào đúng bản đang chạy. Giữ nguyên .env, Compose, dữ liệu và volume. Không nhập lại database/schema.sql và database/seed.sql. Trong thư mục chứa compose.yaml, chạy docker compose up -d --build web.
- Bài test: tests/tutor-transfer-browser.mjs và tests/tutor-course-transfer-browser.mjs. Chỉ chạy với dữ liệu thử nghiệm cô lập.
