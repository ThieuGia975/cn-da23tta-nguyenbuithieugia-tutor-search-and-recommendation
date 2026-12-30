# Báo cáo kiểm thử bảo mật TutorConnect v4.6

## 1. Phạm vi và thiết lập

Bản build v4.6, giao diện theo Headspace design.md, chạy trên máy thử nghiệm riêng với Node.js, MariaDB và Chromium. Tất cả tài khoản, buổi học và dữ liệu đều là fixture demo. Không kiểm thử website bên ngoài hoặc dữ liệu thật.

| Đối tượng | Địa chỉ khi chạy Docker tại máy | Phiên |
|---|---|---|
| Học sinh/phụ huynh | http://localhost:8080/login → /login/student | tc_session, audience tutorconnect |
| Gia sư | http://localhost:8080/login → /login/tutor | tc_session, audience tutorconnect |
| Quản trị | http://127.0.0.1:8080/admin/login | tc_admin_session, audience tutorconnect-admin |

Một container web, cùng CSDL và cổng 8080. Hai hostname loopback là hai origin riêng; dùng hai tab thường, không cần cửa sổ ẩn danh. /admin/login trên localhost cũng hoạt động và có phiên riêng theo cookie/namespace/audience, nhưng khác hostname mới có lớp cách ly origin. Học sinh/phụ huynh cùng role student; gia sư và học sinh dùng chung loại phiên user. Admin có cổng riêng, không đăng ký hay social login; /login/admin chuyển hướng sang /admin/login. POST /api/login/admin trả 403; dùng /admin-api/login/admin. Admin cookie host-only, HttpOnly, SameSite Strict, Path=/admin-api; user HttpOnly và SameSite Lax. JWT ký HS256, kiểm tra audience, role, trạng thái tài khoản, SessionVersion. Từng cổng logout riêng. Local HTTP chưa bật Secure cookie; triển khai thật phải HTTPS, COOKIE_SECURE=true và bí mật riêng.

## 2. Biện pháp XSS

- React JSX hiển thị chuỗi nhập vào như văn bản: tên, form, hồ sơ, nhận xét, tin nhắn, truy vấn. Không chèn chuỗi người dùng thành HTML thực thi hoặc xóa tùy tiện ký hiệu có ý nghĩa trong công thức toán.
- Metadata HTML SEO trên server được escape theo ngữ cảnh trước khi chèn vào title/attribute. Kiểm tra dữ liệu bằng Zod; URL tài liệu/đề kiểm tra dùng giao thức HTTPS hợp lệ; URL iframe/đăng nhập ngoài dùng nguồn cho phép. Frontend kiểm tra URL trước khi gắn href/chuyển trang. Kết quả không tuyên bố đảm bảo mọi mã độc tương lai.
- CSP: script-src 'self', script-src-attr 'none', object-src 'none', base-uri 'none', form-action 'self'; không cấp unsafe-inline/unsafe-eval cho script. style-src vẫn hỗ trợ inline style của giao diện, không phải script. X-Content-Type-Options: nosniff. File học liệu MIME được kiểm tra, không công khai thư mục lưu file và kiểm tra quyền khi yêu cầu.
- CSP là lớp bổ sung, không thay cho render an toàn và xác thực URL.

## 3. Biện pháp clickjacking

Content-Security-Policy: frame-ancestors 'none' và X-Frame-Options: DENY. Chặn mọi ancestor, kể cả cùng origin. frame-src vẫn cho phép video từ YouTube/Vimeo/Google Drive hợp lệ bên trong TutorConnect, không phải cho phép website khác nhúng app. Header áp dụng toàn ứng dụng.

## 4. Kết quả quan sát

Thực thi tests/security-v46-browser.py. Các chuỗi thử thực thi chỉ đặt cờ boolean vô hại tại trình duyệt local nếu bị diễn giải thành code. Không gửi dữ liệu hoặc tấn công ngoài môi trường thử.

| Mã | Tình huống | Kết quả |
|---|---|---|
| AUTH-01 | /login chỉ có 2 lựa chọn user | Đạt |
| AUTH-02 | Học sinh đăng nhập vào /student | Đạt |
| AUTH-03 | Admin form riêng, không social, vào /admin | Đạt |
| AUTH-04 | Admin và student cùng context, hai /me đúng vai trò | Đạt |
| AUTH-05 | Cookie riêng, admin Path=/admin-api, HttpOnly/Strict | Đạt |
| AUTH-05b | JWT thử hoán đổi audience bị từ chối | Đạt |
| AUTH-06 | Sai cổng/role/namespace, không cấp phiên sai | Đạt |
| AUTH-07 | Logout admin giữ phiên học sinh | Đạt |
| AUTH-08 | Logout học sinh giữ phiên admin | Đạt |
| AUTH-09 | Gia sư chọn role, đăng nhập /tutor | Đạt |
| AUTH-10 | localhost user và 127.0.0.1 admin cùng port, đúng phiên | Đạt |
| XSS-01 | Nhập markup/event marker trong form nhận xét thực tế, xem hồ sơ: literal text, cờ không đổi, không có DOM probe | Đạt |
| XSS-02 | Cùng nhận xét trong bảng admin: văn bản, không thực thi | Đạt |
| XSS-03 | Headline/bio markup và script marker: văn bản, meta HTML encode | Đạt |
| XSS-04 | Từ khóa tìm có markup: input/text, không thực thi | Đạt |
| XSS-05 | Tin nhắn SVG/event marker: hai phía thấy literal text | Đạt |
| XSS-06 | URL executable javascript: và data: bị API từ chối 400 | Đạt |
| XSS-07 | Tên chứa markup từ form đăng ký: admin hiển thị văn bản | Đạt |
| SEC-01 | 9 tuyến HTML/API có CSP, DENY, nosniff | Đạt |
| CJ-cross-01 | Origin khác cổng nhúng / | Đạt |
| CJ-cross-02 | Origin khác cổng nhúng /login/student | Đạt |
| CJ-cross-03 | Origin khác cổng nhúng /admin/login | Đạt |
| CJ-same-01 | Cùng origin thử nhúng / | Đạt |
| CJ-same-02 | Cùng origin thử nhúng /login/student | Đạt |
| CJ-same-03 | Cùng origin thử nhúng /admin/login | Đạt |

**Tổng 25/25 nhóm kiểm tra đạt**: 11 xác thực, 7 XSS, 1 header (9 URL), 6 lần nhúng iframe. Cả 6 lần nhận HTTP 200 có CSP từ máy chủ thật, Chromium trả net::ERR_BLOCKED_BY_RESPONSE, không hiển thị app trong iframe. Không chỉ kiểm tra header. Hình minh họa và log trong security-evidence/.

Kiểm thử hồi quy: 30 unit test backend đạt; build frontend/backend thành công; smoke nghiệp vụ (tìm/gợi ý, trợ lý, role, đặt lịch, tin nhắn, admin), tải ảnh/video và duyệt, quyền học liệu đúng lớp, phát video Chromium đều đạt trên fixture. Kiểm thử role portals trên 390/320 px và phân quyền admin (tạo tài khoản chuyên trách, đổi phạm vi, thu hồi phiên, tạm khóa/khôi phục, audit và mobile) cũng đạt. Thiết kế kiểm tra 13 trang công khai desktop 1440 và mobile 390 sáng/tối, 320 sáng, dashboard ba vai desktop/mobile; không tràn ngang trong các trang được kiểm tra.

## 5. Giới hạn

Đạt các ca thử đã nêu, không phải chứng nhận bảo mật toàn diện hoặc bảo đảm tuyệt đối. Chưa kiểm tra Windows/Docker Desktop/MySQL 8.4 của Gia hoặc triển khai Internet. Cần tiếp tục rà soát cấp quyền từng API, phụ thuộc, upload, HTTPS/bí mật, theo dõi lỗi, sao lưu và thử lại khi thay đổi code.

## Tài liệu tham khảo

- OWASP, [Cross Site Scripting Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html).
- OWASP, [React Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/React_Security_Cheat_Sheet.html).
- OWASP, [Clickjacking Defense Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Clickjacking_Defense_Cheat_Sheet.html).
- OWASP, [Content Security Policy Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html).

