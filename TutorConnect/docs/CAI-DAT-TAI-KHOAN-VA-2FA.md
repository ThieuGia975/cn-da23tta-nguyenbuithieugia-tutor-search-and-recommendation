# Cài đặt tài khoản và xác thực hai bước v4.7

## Chạy tại localhost (mặc định)
- Người học hoặc gia sư: http://localhost:8080/login, chọn cổng tương ứng. Cài đặt: /student/settings hoặc /tutor/settings.
- Quản trị: http://127.0.0.1:8080/admin/login, cài đặt /admin/settings. Cả hai cổng chạy trên một dịch vụ, một CSDL và hai cookie độc lập. Admin và người dùng có thể sử dụng đồng thời.
- AUTH_MODE=local, COOKIE_SECURE=false, không bắt buộc đổi mật khẩu hoặc bật 2FA. Nếu đã chủ động bật 2FA, lần đăng nhập tiếp theo cần mã OTP ngay cả ở localhost.
- Compose mặc định chỉ publish cổng trên 127.0.0.1:8080 (trừ khi WEB_BIND/WEB_PORT đã được ghi đè). Không đưa chế độ local ra Internet qua tunnel hay reverse proxy. Không sử dụng mật khẩu mặc định trên dịch vụ công khai.

## Thiết lập 2FA
1. Mở Cài đặt tài khoản → Xác thực hai bước, nhập mật khẩu hiện tại.
2. Dùng Authenticator quét QR hoặc nhập khóa Base32 thủ công. Không chia sẻ QR/khóa. Mã QR sinh trong backend, không gọi dịch vụ QR bên ngoài. Thiết lập hết hạn sau 10 phút.
3. Nhập mật khẩu và mã 6 chữ số để xác nhận. Cơ chế RFC 6238 (30 giây, HMAC-SHA1, cửa sổ ±1 bước, không chấp nhận bước đã dùng). Hệ thống hiển thị 8 mã khôi phục ngẫu nhiên đúng một lần; lưu riêng.
4. Đăng xuất và đăng nhập lại, màn hình xác thực yêu cầu OTP hoặc mã khôi phục chưa dùng. Mật khẩu đúng chỉ tạo phiên thử thách 5 phút, chưa cấp JWT đăng nhập. Sau 5 lần sai cần đăng nhập lại; nhiều lần sai liên tiếp dẫn đến khóa xác thực tạm thời 15 phút. Giới hạn gửi yêu cầu theo IP.
5. Có thể tạo lại mã khôi phục bằng mật khẩu và OTP/mã khôi phục; mã cũ hết hiệu lực. Ở chế độ local, người dùng có thể tắt 2FA bằng mật khẩu và mã hợp lệ. Admin public không được tắt.

Khóa TOTP được mã hóa AES-256-GCM, mã khôi phục và token email lưu SHA-256; mật khẩu mới băm Argon2id. Khi thay đổi mật khẩu, email, bật/tắt MFA hoặc thu hồi phiên, SessionVersion tăng, các JWT cũ hết hiệu lực, các kết nối được đóng; phiên hiện tại được cấp lại đúng vai trò. Thu hồi phiên khác không ảnh hưởng tài khoản khác. Nhật ký cá nhân không ghi OTP, mật khẩu hay khóa.

Trước khi bật 2FA lần đầu, nên tạo ACCOUNT_SECURITY_KEY ngẫu nhiên và lưu trong .env. Dùng một khóa ổn định để đọc lại bí mật TOTP sau khi restart; sao lưu khóa cùng DB. Nếu bỏ trống ở local, mã hóa dựa trên JWT_SECRET: đổi JWT_SECRET hoặc thêm khóa riêng sau khi đã bật 2FA có thể khiến khóa cũ không đọc được. Hãy tắt 2FA trong local bằng mã hợp lệ, đổi cấu hình/khóa rồi thiết lập lại, trước khi chuyển public. Không đưa .env lên Git.

## Chế độ public
Trước khi đưa lên Internet, tạo khóa độc lập tối thiểu 32 ký tự, JWT_SECRET ngẫu nhiên; không dùng khóa local mẫu. Cấu hình bằng .env (không sao chép nguyên dòng giá trị minh họa):

AUTH_MODE=public
COOKIE_SECURE=true
APP_BASE_URL=https://ten-mien-cua-ban
ACCOUNT_SECURITY_KEY=<khóa riêng đã dùng khi thiết lập MFA>
JWT_SECRET=<khóa khác, ngẫu nhiên, dài>
DEMO_SEED_V3=false

Chỉ dùng TRUST_PROXY=1 nếu có reverse proxy tin cậy kiểm soát X-Forwarded-*; cấu hình HTTPS thật. Nên chặn đường dẫn /admin và /admin-api tại proxy công khai của người dùng; cung cấp tên miền riêng, xác thực cổng quản trị và giới hạn truy cập. Không mở cổng MySQL. AUTH_MODE=public là chế độ bắt buộc xác thực, không phải chứng nhận hệ thống đủ điều kiện vận hành thương mại.

Chuẩn bị từng admin khi hệ thống còn truy cập riêng: đổi mật khẩu mặc định, bật 2FA, lưu mã khôi phục, kiểm tra đăng nhập. Sau đó mới chuyển AUTH_MODE=public. Backend từ chối admin chưa đổi mật khẩu hoặc chưa bật 2FA, không tự cho đăng ký yếu tố thứ hai trên mạng công khai. Tài khoản quản trị mới cần thiết lập trong môi trường kiểm soát riêng trước khi được dùng trên public. Không cấu hình email thật chỉ để thử 2FA. Admin không dùng quên mật khẩu qua email hoặc đăng nhập mạng xã hội. Nếu mất toàn bộ thông tin xác thực, phải xử lý phục hồi tài khoản qua người vận hành có quyền trên máy chủ; không có đường vòng công khai.

Dữ liệu khởi tạo và dữ liệu đã seed là mẫu, phải tách khỏi dữ liệu phục vụ thực tế trước khi công bố dịch vụ. Đổi DEMO_SEED_V3=false không xóa dữ liệu đã tồn tại; không xóa volume. Thanh toán nội bộ vẫn không chuyển tiền thật. Thông báo này vẫn hiển thị ở chức năng tài chính. Không nhập giấy tờ hay dữ liệu trẻ em thật trong môi trường kiểm thử.

## Xác minh email và khôi phục mật khẩu
Tùy chọn: dùng Resend (https://resend.com/docs/api-reference/emails/send-email), tạo API key quyền gửi và địa chỉ gửi thuộc domain đã xác minh.
- ACCOUNT_MAIL_API_KEY= khóa gửi riêng
- ACCOUNT_MAIL_FROM= địa chỉ gửi đã xác minh
- Không cấu hình: không có mã gửi giả; UI thông báo dịch vụ chưa bật.
- Có cấu hình: người dùng đang đăng nhập xác thực lại mật khẩu, và OTP/mã khôi phục nếu có. Hệ thống gửi mã ngẫu nhiên dùng một lần đến địa chỉ mới; mã có hiệu lực 15 phút. Sau xác minh, email thay đổi, phiên cũ hết hiệu lực.
- Khôi phục mật khẩu chỉ dành cho tài khoản học viên/gia sư có email đã xác minh, bằng token một lần và thêm mã OTP nếu đã bật MFA. Tài khoản Google mới có email đã xác minh từ Google có thể thiết lập mật khẩu qua luồng này khi gửi thư được bật. Tài khoản social-only chưa có mật khẩu hoặc địa chỉ đã xác minh sẽ cần thiết lập thông tin đăng nhập theo cách phù hợp trước khi bật TOTP. Admin sử dụng mã khôi phục cho yếu tố thứ hai, không dùng email để bỏ qua MFA.

Không gửi API key, mã OTP, khóa QR hoặc mã khôi phục trong Git, báo cáo hay tin nhắn. Tích hợp gửi email đã được kiểm thử bằng dịch vụ giả lập khép kín; chưa dùng tài khoản Resend thật.

## Nguồn
- RFC 6238: https://www.rfc-editor.org/rfc/rfc6238.html
- OWASP MFA: https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html
- Resend email API: https://resend.com/docs/api-reference/emails/send-email
