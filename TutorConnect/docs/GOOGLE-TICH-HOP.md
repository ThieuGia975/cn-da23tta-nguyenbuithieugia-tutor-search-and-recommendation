# Tích hợp Google Workspace

| API | Chức năng trong LearnBridge | Scope |
|---|---|---|
| Google Calendar | Đẩy buổi học **đã xác nhận** thành sự kiện (cập nhật/gỡ khi đổi/hủy; không tạo trùng nhờ `tcBooking`) | `calendar.events` |
| Google Tasks | Đẩy ghi chú cá nhân và bài tập (học sinh) vào danh sách học tập "LearnBridge" (giữ danh sách cũ đã liên kết); bài đã nộp → hoàn thành | `tasks` |
| Google Classroom | Gia sư tạo lớp, mời học sinh (theo email tài khoản), giao bài từ nhật ký buổi học | `classroom.courses`, `classroom.coursework.students`, `classroom.rosters` |
| Google Meet | Gia sư tạo phòng cho buổi đã xác nhận; học sinh thấy liên kết trong thẻ yêu cầu | `meetings.space.created` |
| Google Drive | Tải tài liệu (PDF/PNG/JPG/TXT/DOCX ≤4 MiB) vào thư mục "LearnBridge" (giữ thư mục cũ đã liên kết), chia sẻ quyền xem cho bên còn lại | `drive.file` (chỉ tệp do ứng dụng tạo) |
| Gmail | Gửi email nhắc lịch từ chính Gmail của người dùng (tối đa 1 lần/6 giờ/buổi) | `gmail.send` |

## Thiết lập
1. Google Cloud Console → tạo project → **bật 6 API** ở bảng trên (Calendar, Tasks, Classroom, Meet REST, Drive, Gmail).
2. OAuth consent screen: thêm các scope trên; thêm tài khoản thử nghiệm (Testing).
3. Credentials → **OAuth client ID (Web application)**; Authorized redirect URI: `https://<domain>/api/google/callback` (cục bộ: `http://localhost:8080/api/google/callback`).
4. Điền `.env`: `APP_BASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (và tùy chọn `GOOGLE_REDIRECT_URI`, `TOKEN_ENC_KEY`). Khởi động lại.
5. Đăng nhập → **Tích hợp Google** → chọn quyền → Kết nối.

## Bảo mật & quyền riêng tư
- Cấp quyền theo từng tính năng, có thể cấp thêm sau; **Ngắt kết nối** thu hồi token và xóa liên kết cục bộ.
- Refresh token mã hóa AES-256-GCM (khóa từ `TOKEN_ENC_KEY` hoặc `JWT_SECRET`); tham số `state` OAuth là JWT gắn với tài khoản đang đăng nhập, hết hạn sau 10 phút.
- Đồng bộ **một chiều** LearnBridge → Google; đổi lịch trên LearnBridge, không sửa sự kiện trên Google.
- Phòng Meet tạo với quyền truy cập `OPEN` (ai có liên kết vào được) để học sinh vào không cần được chủ phòng duyệt; đổi sang `TRUSTED` trong `google.ts` nếu cần chặt hơn.
- Lỗi Google (hết quyền, API chưa bật, vượt hạn mức) được trả về thông báo tiếng Việt; không làm hỏng thao tác đặt lịch chính.

## Kiểm thử
`tests/google.py` chạy một máy chủ Google giả (cổng 9099) với `GOOGLE_API_OVERRIDE=http://127.0.0.1:9099` và kiểm tra: đổi mã OAuth, token được mã hóa, đồng bộ Calendar idempotent, Tasks, Meet (chỉ gia sư, idempotent), Gmail (RFC 822, giới hạn tần suất), Drive (multipart, chia sẻ quyền), Classroom, ngắt kết nối. Đây **không** thay thế việc thử với Google thật.
