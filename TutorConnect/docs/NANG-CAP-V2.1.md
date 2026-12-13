# TutorConnect v2.1: so sánh gia sư và đổi lịch có xác nhận

## 1. Cập nhật từ bản v2 đang chạy (Windows)
1. Sao lưu dữ liệu MySQL trước khi nâng cấp. Giữ thư mục và ZIP bản v2 làm bản dự phòng.
2. Giải nén ZIP v2.1 vào thư mục riêng. Mở thư mục `TutorConnect` mới, nơi có `compose.yaml`. **Copy file `.env` của bản v2 đang chạy** vào đây; không gửi file này cho người khác và không tạo lại các mật khẩu DB đã dùng. Nếu đang mở web ở cổng 8081, sửa hoặc giữ `WEB_PORT=8081` trong file này.
3. Tên project mặc định của cả hai bản là `tutorconnect-v2`. Nếu trước đây chạy Compose với `-p` hoặc `COMPOSE_PROJECT_NAME`, dùng lại chính tên project đó. Nếu chạy nhiều bản demo, chỉ nâng cấp đúng project cần thiết.
4. Mở PowerShell tại thư mục mới. Kiểm tra DB cũ hiện được nhìn thấy:
   ```powershell
   docker compose ps db
   ```
   Chờ DB báo healthy. Nếu không thấy container DB cũ, kiểm tra lại tên project trước khi tiếp tục; đừng khởi tạo DB mới nếu mục đích là giữ dữ liệu. Nếu đây là lần cài mới, dùng `powershell -ExecutionPolicy Bypass -File .\run-windows.ps1` như README.
5. Khi DB đang chạy, chỉ build và thay container web:
   ```powershell
   docker compose up -d --build --no-deps web
   docker compose port web 3000
   docker compose logs --tail=30 web
   ```
   Nếu trước đây đã bật Python qua biến PowerShell hoặc qua profile, giữ cấu hình đó. Việc nâng cấp không yêu cầu dừng hoặc tạo lại DB. Mở lại cổng Windows đã dùng (8080 hoặc 8081), vào `/api/health` và kiểm tra `{"ok":true}`. **Không chạy `docker compose down -v`**.
6. Khi khởi động, web kiểm tra và chỉ tạo thêm bảng `booking_reschedules` nếu chưa có. Không đổi hoặc xóa bảng cũ, không nạp lại seed. MySQL do Compose tạo đã cấp quyền trên database; tài khoản triển khai riêng cần quyền tạo bảng lần đầu hoặc nhờ người quản trị DB áp dụng DDL trong `backend/src/rescheduling.ts`. Nếu cần quay lại bản v2, build web từ thư mục cũ, không xóa bảng mới.

## 2. So sánh gia sư
- Từ trang **Tìm gia sư**, bấm **So sánh** trên một hồ sơ, hoặc mở mục **So sánh** trên thanh điều hướng.
- Tìm thêm ghép tối đa ba hồ sơ. Xem học phí theo giờ, môn dạy, cấp lớp, hình thức, khu vực, kinh nghiệm, học vấn, điểm đánh giá và số lượt phản hồi.
- Bật **Chỉ hiện điểm khác nhau** nếu bảng quá dài. Bảng hiển thị buổi rảnh chung và đánh dấu mức thấp nhất trong các học phí đã công bố; không mặc định người rẻ nhất là tốt nhất.
- Sao chép đường dẫn nếu muốn học sinh/phụ huynh cùng xem. URL chỉ mang các ID hồ sơ công khai; không lưu tiêu chí riêng tư, không cần đăng nhập. Hồ sơ chưa duyệt, bị khóa hoặc không còn tồn tại không được trả về. Xem hồ sơ để kiểm tra giờ học theo ngày thực tế, không dùng lịch tuần thay cho giờ trống.

## 3. Đổi lịch có xác nhận hai bên
1. Học sinh đặt lịch rồi gia sư nhận dạy. Trong **Yêu cầu học**, một bên mở **Đổi lịch / xem đề xuất** ở buổi đã xác nhận.
2. Chọn ngày và giờ khác; ghi lý do nếu cần. Sau khi gửi, hệ thống giữ lịch cũ và thông báo qua chuông trong ứng dụng. **Giờ đề xuất không giữ chỗ**.
3. Người nhận xác nhận hoặc từ chối. Người gửi chỉ được rút, không thể tự xác nhận. Một buổi chỉ được có một đề xuất đang chờ; lịch sử quyết định còn lại để hai bên đối chiếu.
4. Khi đồng ý, backend kiểm tra lại giờ rảnh và xung đột của cả gia sư lẫn học sinh trong giao dịch DB rồi cập nhật chính buổi học hiện có. Lịch tháng, thông báo, tin nhắn và đánh giá vẫn gắn với cùng ID buổi học.
5. Nếu giờ mới đã bị người khác đặt: chỉ báo xung đột, vẫn giữ giờ cũ. Người nhận có thể từ chối để đề xuất lại. Hủy buổi hoặc qua giờ bắt đầu cũ/mới làm đề xuất hết hiệu lực.

## 4. API và kiểm thử
- `GET /api/compare?ids=1,2`: tối đa 3 ID; trả hồ sơ theo thứ tự chọn và `missingIds`.
- `GET /api/bookings/:id/reschedules`: lịch sử dành cho hai người tham gia.
- `POST /api/bookings/:id/reschedules` với `{date,time,note?}`.
- `PATCH /api/bookings/:id/reschedules` với `{proposalId,action}`, action `accept | decline | withdraw`.
- Kiểm thử bằng `python tests/advanced.py` trên **DB demo riêng**, không chạy trên dữ liệu thật. Ca kiểm thử gồm người lạ bị chặn, người gửi không tự duyệt, không có hai đề xuất đang chờ, từ chối/rút, bỏ lịch cũ chỉ khi xác nhận thành công, giờ mới đã bị đặt và lịch sử hết hiệu lực.

Đây là hai tính năng ở trực tiếp hai điểm cần ra quyết định của đề tài: **chọn ai** và **điều chỉnh lịch thế nào**. Bản này không thêm thanh toán hoặc dịch vụ email/SMS.
