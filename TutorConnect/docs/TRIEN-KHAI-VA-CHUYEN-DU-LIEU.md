# Triển khai thử nghiệm và bảo toàn dữ liệu

## A. Máy cá nhân (khuyến nghị)
Dùng Docker Compose trong thư mục này. Tên project Docker mới là `tutorconnect-v2` và volume riêng là `data_v2`; chạy bản mới không đè volume của bản PHP. Có thể chạy hai bản đồng thời nếu chọn cổng khác nhau. Mã nguồn ZIP không chứa file .env riêng, mật khẩu thật hay cơ sở dữ liệu cá nhân.

## B. Demo HTTPS trên Render (tuỳ chọn)
- Dùng repo riêng, Dockerfile ở cấp gốc. Chỉ sử dụng `render.yaml` khi đã chọn DB MySQL và có thông tin kết nối.
- Dùng một dịch vụ web phục vụ cả trang React và API cùng domain. Vì vậy giữ cookie HttpOnly đơn giản hơn tách hai domain. Cấu hình `COOKIE_SECURE=true`, `TRUST_PROXY=1`, JWT secret dài/ngẫu nhiên và `DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME` trong biến môi trường.
- Chuẩn bị DB bằng `database/schema.sql` rồi `database/02-upgrade.sql`. **Không nạp `seed.sql` vào dịch vụ công khai.** Tạo tài khoản quản trị bằng quy trình do nhóm kiểm soát: đăng ký một tài khoản của nhóm sau khi dựng môi trường riêng, rồi nâng vai trò đúng tài khoản bằng SQL của DB quản trị trước khi mở demo. Không gửi khóa bí mật vào React.
- Nếu cần tách frontend lên Vercel vì đề cương, cấu hình rewrite `/api/:path*` đến API Render **trước** fallback trang React, và khai báo domain frontend trong `APP_ORIGINS` ở backend. Kiểm tra cookie đăng nhập thực tế trên domain đó trước khi trình diễn. ZIP này mặc định dùng một domain và không bao gồm cấu hình Vercel riêng.
- MySQL cần nơi lưu trữ lâu dài, sao lưu định kỳ và kết nối được từ web. Không để MySQL trên ổ tạm. Python nên là dịch vụ riêng tư; chỉ Express gọi, không publish endpoint cho người dùng cuối.

## C. Chuyển dữ liệu bản PHP
Chỉ làm nếu bạn đã có dữ liệu cần giữ. Nếu chỉ chạy demo, dùng DB mới của Compose.
1. Giữ bản PHP hoạt động hoặc sao lưu toàn bộ trước. Xuất schema và dữ liệu cũ bằng `mysqldump` trên máy/instance cũ.
2. Tạo **DB trống riêng**, nhập bản sao lưu. Không nhập chồng lên DB đã chạy seed v2.
3. Trên DB bản sao, chạy **một lần** `database/02-upgrade.sql`. Script bổ sung cột ngày/giờ, hiển thị đánh giá, mục tiêu gia sư và các bảng tin nhắn, thông báo, ảnh. Không chạy lại `schema.sql` hay `seed.sql` sau khi nhập DB cũ. Lưu ý MySQL DDL có thể commit từng bước; nếu lỗi giữa chừng, kiểm tra bảng/cột đã tạo hoặc khôi phục DB bản sao rồi xử lý lại.
4. Cấp tài khoản kết nối có quyền trên DB bản sao; trỏ backend v2 vào DB đó. Đếm lại học sinh, gia sư, yêu cầu và đánh giá. Kiểm tra đăng nhập trên một tài khoản thử trước. Node xác minh bcrypt từ PHP, sau đó băm lại bằng Argon2id. Không yêu cầu nhập lại mật khẩu để chuyển bảng.
5. Các yêu cầu cũ chưa có ngày/giờ không bị gán giờ giả. Ảnh tải lên lưu trong thư mục PHP không tự được copy vào bảng ảnh mới; có thể tải lại từng ảnh trong hồ sơ. Xác minh luồng cũ và mới trước khi dừng bản PHP.
