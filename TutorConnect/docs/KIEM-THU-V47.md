# Kết quả kiểm thử TutorConnect v4.7

Môi trường: Node.js, MariaDB tương thích MySQL, Chromium headless trong cơ sở dữ liệu kiểm thử cô lập, không truy cập tài khoản hoặc cơ sở dữ liệu thật. Không triển khai công khai trong quá trình kiểm thử.

- 31/31 kiểm thử đơn vị, trong đó có vector RFC 6238, build TypeScript backend và frontend thành công.
- 25 nhóm kiểm tra tài khoản/2FA/chức năng trên trình duyệt/API, 4 nhóm kiểm tra chế độ public: đăng nhập localhost không bắt buộc đổi mật khẩu, tách phiên, sửa tên, đổi mật khẩu, QR TOTP sinh nội bộ, không cấp phiên trước OTP, mã khôi phục một lần và xoay vòng, đăng xuất thiết bị khác, 2FA tùy chọn của học viên, giới hạn 5 lần sai và khóa tạm thời theo tài khoản, xác minh/đổi email và reset mật khẩu qua token một lần. Gửi thư dùng fixture thay thế riêng API Resend, không gửi email thật. Public được kiểm tra với cấu hình HTTPS/cookie Secure và HTTP loopback để mô phỏng tầng proxy; không khẳng định đã chạy dưới tên miền thật.
- 25 nhóm hồi quy bảo mật từ v4.6 đạt, gồm XSS lưu trữ/phản chiếu, escape SEO, input, chat, URL, clickjacking từ iframe cùng/khác origin, và phiên đăng nhập. Headers trên 9 đường dẫn.
- Smoke test danh mục, gợi ý, chatbot, đặt lịch, tài khoản, nhắn tin, thông báo, quản trị và hủy lịch đạt; kiểm thử upload ảnh/video học liệu v4.5 đạt.
- 13 đường dẫn công khai ở 1440px sáng/tối, 1280px sáng, 390px sáng/tối, 320px sáng; 3 dashboard ở desktop/mobile. Không phát hiện tràn ngang trong các trường hợp thử; trang cài đặt mobile riêng được kiểm tra ở 390px.
- Mã nguồn TypeScript, TSX, JS, CSS, HTML, JSON/YAML cấu hình, Python được định dạng lại; giữ khóa phiên bản phụ thuộc, CSS chức năng, không thêm chú thích thừa. Build cảnh báo và lỗi được kiểm tra; sửa biểu thức tìm meta HTML để đảm bảo phần escape SEO vẫn hoạt động sau format.

Ảnh màn hình trong v47-evidence chỉ sử dụng tài khoản và dữ liệu kiểm thử; không lưu ảnh QR, khóa TOTP, mã khôi phục, token email hoặc thông tin mật. Kết quả từng nhóm: v47-evidence/results.txt.

Không tuyên bố bảo mật tuyệt đối hoặc vận hành thương mại. Chưa kiểm thử SMTP/Resend thật, Google/Facebook thật, TLS/DNS public, MySQL 8.4 trên Docker Desktop Windows hay dữ liệu hiện có của sinh viên. Không tiến hành giao dịch tiền thật. Cấu hình Compose giữ project, DB volume và object volume, mặc định loopback 8080.
