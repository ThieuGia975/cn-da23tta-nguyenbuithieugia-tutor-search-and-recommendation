# Đăng nhập và đăng ký bằng Google hoặc Facebook

## Phạm vi
- Học viên/phụ huynh và gia sư có cổng riêng. Vai trò được kiểm tra trên máy chủ, không chỉ ẩn nút ở giao diện.
- Quản trị dùng cổng `/admin/login`, email và mật khẩu. Không đăng ký hoặc đăng nhập quản trị qua mạng xã hội.
- Đăng ký mới bằng mạng xã hội chỉ xảy ra từ luồng **Đăng ký**, theo vai trò đã chọn. Gia sư mới vẫn ở trạng thái chờ duyệt; các bước về quyền riêng tư/người giám hộ của TutorConnect không thay đổi. Tài khoản tạo qua Google/Facebook dùng chính nhà cung cấp đó để đăng nhập; hệ thống không gửi mật khẩu mặc định.
- Muốn dùng mạng xã hội với tài khoản email/mật khẩu hiện có, đăng nhập bằng mật khẩu trước rồi **liên kết chủ động** trong hồ sơ. Hệ thống yêu cầu nhập lại mật khẩu và email bên nhà cung cấp phải trùng email TutorConnect. Không tự ghép tài khoản dựa trên email trùng. Nếu email không được nhà cung cấp trả về ở lần đăng ký/liên kết, dùng email/mật khẩu hoặc cấp quyền email rồi thử lại. Tài khoản mạng xã hội đã liên kết vẫn được nhận diện theo định danh, không theo email thay đổi ở nhà cung cấp.
- TutorConnect không yêu cầu quyền Calendar/Drive hoặc quyền ghi dữ liệu vào tài khoản Google/Facebook. Kết nối này độc lập với tích hợp Google Workspace. Không lưu mã truy cập, mã làm mới hoặc mật khẩu do nhà cung cấp quản lý.
- Bảng liên kết chỉ lưu dấu định danh và khóa tài khoản nội bộ, xóa theo khi tài khoản được xóa thật trong cơ sở dữ liệu. Quy trình xóa toàn tài khoản vẫn cần đối chiếu thủ công như trước.

## Cấu hình ở máy phát triển

1. Giữ nguyên thư mục Compose đang chạy, `.env` và volume. Đừng đăng công khai giá trị bí mật hoặc gửi chúng qua chat.
2. Chọn **một địa chỉ chính xác** để mở website, ví dụ `http://localhost:8080` khi phát triển với Google. Đặt `APP_BASE_URL` đúng địa chỉ đó, không chứa đường dẫn. Sử dụng HTTPS ngoài loopback. Không trộn `127.0.0.1` với `localhost` vì cookie được gắn theo tên máy.
3. **Google:** Trong Google Cloud tạo OAuth client loại **Web application** dành riêng cho đăng nhập. Thêm URI chuyển hướng đúng, ví dụ `http://localhost:8080/api/auth/social/google/callback`, và thêm tài khoản thử nghiệm vào cấu hình OAuth của ứng dụng nếu đang ở chế độ thử. Điền `GOOGLE_LOGIN_CLIENT_ID` và `GOOGLE_LOGIN_CLIENT_SECRET` dưới đây.
4. **Facebook:** Trong Meta App Dashboard bật Facebook Login cho web theo yêu cầu của ứng dụng; khai báo URI `https://<ten-mien-cua-ban>/api/auth/social/facebook/callback` trong **Valid OAuth Redirect URIs**. Dùng đúng miền HTTPS được chấp nhận và tài khoản có vai trò đủ quyền trong app đang phát triển. Nếu bảng điều khiển không chấp nhận callback HTTP dùng ở máy cục bộ, để Facebook tắt cho tới khi có địa chỉ HTTPS phù hợp; không chuyển website thử nghiệm hoặc dữ liệu thành công khai chỉ để bật nút. Điền `FACEBOOK_LOGIN_APP_ID` và `FACEBOOK_LOGIN_APP_SECRET`. Phiên bản mặc định `v25.0`; nếu đổi, chọn một phiên bản Graph còn được hỗ trợ.
5. Áp dụng cấu hình Compose của bản mới vào đúng project hiện tại, sau đó build lại web. Mở cổng học viên/gia sư và chọn nút nhà cung cấp đã cấu hình. Các nút không cấu hình vẫn không chạy, không tạo tài khoản giả. Đăng nhập email/mật khẩu vẫn dùng được.

```env
APP_BASE_URL=http://localhost:8080
GOOGLE_LOGIN_CLIENT_ID=
GOOGLE_LOGIN_CLIENT_SECRET=
FACEBOOK_LOGIN_APP_ID=
FACEBOOK_LOGIN_APP_SECRET=
FACEBOOK_LOGIN_GRAPH_VERSION=v25.0
```

Khi chạy HTTPS, `APP_BASE_URL` phải là origin HTTPS thực tế, không chứa dấu gạch đường dẫn. Không giữ bí mật trong mã frontend, Git hay báo cáo.

## Kiểm thử
- Chạy kiểm thử tự động bằng máy chủ thử cô lập và dữ liệu mẫu: luồng đăng ký, đăng nhập, liên kết bằng xác thực lại, vai trò, nhận diện theo định danh nhà cung cấp, chặn ghép tài khoản theo email, trạng thái tài khoản và phản hồi lỗi.
- Bộ kiểm thử giả lập điểm cuối Google/Facebook tại lớp HTTP; đây **không** phải kết quả đăng nhập thực tế với một ứng dụng Google/Meta đã được phê duyệt. Thực hiện qua trình duyệt với tài khoản thử nghiệm của bạn sau khi cấu hình.

Tài liệu đối chiếu: [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect), [Google OAuth 2.0 cho web server](https://developers.google.com/identity/protocols/oauth2/web-server), [Meta Graph API Debug Token](https://developers.facebook.com/docs/graph-api/reference/debug_token/), [Meta app secret proof](https://developers.facebook.com/docs/graph-api/guides/secure-requests/), [Phiên bản Meta Graph API](https://developers.facebook.com/docs/graph-api/changelog/versions).
