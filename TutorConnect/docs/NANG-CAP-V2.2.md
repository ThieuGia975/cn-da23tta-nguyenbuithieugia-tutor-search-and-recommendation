# TutorConnect v2.2: khu vực theo vai trò, lịch cá nhân và thanh toán thử nghiệm

## Cập nhật bản đang chạy trên Windows
1. **Sao lưu MySQL**, giữ nguyên thư mục và ZIP bản cũ. Giải nén ZIP mới vào thư mục khác.
2. Copy file **`.env` của bản đang chạy** vào thư mục `TutorConnect` mới (cùng cấp với `compose.yaml`). Không tạo lại mật khẩu MySQL, không gửi file này. Nếu bản hiện tại chạy ở 8081, giữ `WEB_PORT=8081` trong file. Nếu dùng tên Compose tùy chọn qua `-p`, tiếp tục dùng đúng tên đó.
3. Trong PowerShell ở thư mục mới, dùng `docker compose ps db` để xác nhận thấy container MySQL cũ và trạng thái healthy. Chỉ build lại web:
   ```powershell
   docker compose up -d --build --no-deps web
   docker compose port web 3000
   docker compose logs --tail=30 web
   ```
   Mở lại cổng được in ra. Không chạy `docker compose down -v`. Nếu cài mới từ đầu, làm theo README và dùng trình chạy PowerShell.
4. Web tự thêm các bảng cần thiết nếu chưa tồn tại: `booking_reschedules` (v2.1 nếu chưa có), `personal_calendar_notes`, `booking_payments`. Không xóa bảng cũ, không đổi mật khẩu, không nạp lại dữ liệu mẫu. Tài khoản MySQL mặc định của Compose có quyền tạo bảng trong database. Nếu bạn dùng DB riêng với quyền giới hạn, nhờ quản trị viên tạo bảng theo migration trong mã nguồn. Có thể khởi động web cũ từ thư mục bản cũ nếu cần; không xóa các bảng mới khi quay lại.

## Thao tác trong giao diện
- **Học sinh/phụ huynh:** đăng nhập tài khoản học sinh. Dashboard tham khảo ảnh 1: sidebar sáng, banner chào mừng xanh, thẻ lớp học pastel, lịch tháng nhỏ và việc sắp tới. Không tạo lớp học, thành tích hoặc số giờ giả để lấp giao diện.
- **Gia sư:** Dashboard tham khảo ảnh 2: lịch theo tuần, cột tóm tắt, giờ trong ngày và thẻ lịch học. Chỉ hiển thị dữ liệu từ các yêu cầu thật trong CSDL demo/đang dùng; không biến lịch rảnh thành lịch đã nhận.
- **Thông báo:** bấm chuông góc trên bên phải hoặc mục Thông báo ở sidebar. Số chưa đọc và nội dung chỉ thuộc tài khoản đang đăng nhập. Đặt lịch, nhận dạy, nhắn tin, đề xuất đổi lịch và kết quả thanh toán thử nghiệm là các ví dụ phát sinh thông báo. Đây là thông báo **trong web**, không phải email, SMS hoặc thông báo đẩy của trình duyệt.
- **Lịch cá nhân:** vào mục lịch, chọn ngày và tạo ghi chú, có thể bỏ trống giờ hoặc nhập giờ bắt đầu/kết thúc, màu và mô tả. Bạn có thể sửa, xóa và xem lại ghi chú. Lịch cá nhân riêng theo từng tài khoản, không được người kia hoặc quản trị viên mở qua API. Buổi học hiển thị cùng lịch nhưng chỉ chỉnh qua yêu cầu học; ghi chú không giữ chỗ hay chặn đặt lịch.
- **Thanh toán học phí:** chọn yêu cầu có ngày giờ và đã được gia sư nhận, rồi mở mục Thanh toán học phí trong thẻ yêu cầu. Trong mặc định mô phỏng, bấm tạo giao dịch thử rồi mô phỏng thành công/thất bại; không nhập số thẻ. Giá lấy từ server, lưu theo giao dịch. Gia sư xem trạng thái, không thể thanh toán thay học sinh. Tab thanh toán liệt kê lịch sử thử nghiệm.
- **VNPAY Sandbox:** xem [hướng dẫn thanh toán](THANH-TOAN.md) để cấu hình mã sandbox, secret và HTTPS callback. Không dùng cấu hình live; không có thu tiền thật, rút tiền hay hoàn tiền tự động. Trình duyệt quay về chỉ để hiển thị; máy chủ phải nhận IPN đã xác thực mới ghi trạng thái xác nhận. Web chạy riêng trên localhost không nhận được IPN từ bên ngoài.

## Kịch bản demo 5 phút
1. Học sinh tạo ghi chú “Ôn Toán”, đổi màu và kiểm tra ghi chú không hiện trong tài khoản gia sư.
2. Học sinh đặt một buổi có ngày/giờ; gia sư mở chuông, bấm thông báo và nhận dạy. Học sinh thấy trạng thái mới trong lịch và thông báo.
3. Học sinh mở thanh toán mô phỏng, thử thất bại, tạo lại và thử thành công. Tải lại trang để thấy trạng thái lưu trong DB; gia sư kiểm tra trạng thái của cùng buổi.
4. Chuyển màn hình sang cỡ điện thoại, kiểm tra sidebar, lịch và chuông vẫn dùng được.
