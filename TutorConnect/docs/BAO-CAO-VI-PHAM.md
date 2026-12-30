# Báo cáo vi phạm và khóa tài khoản · TutorConnect v3.9.3

## Cập nhật bản đang chạy (Windows, cổng 8080)

1. Sao lưu mã nguồn và MySQL trước khi nâng cấp. Giải nén ZIP vào thư mục tạm.
2. Mở PowerShell trong **thư mục TutorConnect đang chạy**, đúng chỗ chứa `compose.yaml` và `.env`. Từ thư mục vừa giải nén, chép đè `backend/src` và `frontend/src` vào đúng hai thư mục tương ứng của bản đang chạy. Không ghi đè `.env`, không đổi tên Compose project, không chép lại SQL khởi tạo vào DB.
3. Giữ `WEB_PORT=8080` trong `.env` của bản đang chạy. Giữ lại các cấu hình DB, JWT, khóa Google và kho tệp riêng hiện có. Chạy lần lượt:

   ```powershell
   Test-Path .\compose.yaml
   ```

   ```powershell
   docker compose up -d --build
   ```

   ```powershell
   docker compose ps
   ```

   Mở http://localhost:8080. Máy chủ thêm cột, trạng thái và bảng mới khi khởi động; không nạp lại dữ liệu cũ. Không dùng `docker compose down -v`.

## Trình diễn bằng tài khoản demo

1. **Học sinh/Phụ huynh hoặc Gia sư:** trên hồ sơ gia sư khác, bấm **Báo cáo hồ sơ**. Trong hội thoại, có **Báo cáo tin nhắn** ở từng tin nhắn văn bản của đối phương. Trong thẻ chi tiết yêu cầu học, có **Báo cáo người dùng**, không thay cho chức năng tranh chấp buổi học.
2. **Quản trị → Báo cáo vi phạm:** số cạnh mục cho biết tổng báo cáo đang mở và khiếu nại đang chờ. Mở vụ việc, xem lý do, mô tả và (nếu có) **đúng tin nhắn được chọn**. Không có quyền mở toàn bộ hội thoại hoặc ảnh đính kèm từ mục này. Báo cáo hồ sơ có đường dẫn tới hồ sơ công khai nếu vẫn còn hiển thị.
3. **Xử lý:** ghi căn cứ và chuyển sang Đang xem xét, đóng báo cáo, hoặc đánh dấu Đã xử lý. Có thể không áp dụng biện pháp, cảnh cáo, khóa tạm 1/3/7/14/30 ngày hoặc khóa không thời hạn. Hệ thống không tự khóa vì số lượng báo cáo hay từ khóa. Lý do công khai cho người bị xử lý khác với ghi chú nội bộ; không nhập danh tính người báo cáo vào lý do công khai.
4. **Kiểm tra sau khi khóa:** thử truy cập API riêng ở một phiên cũ hoặc làm mới khu vực cá nhân. Tài khoản bị chặn cả khi đang có cookie; kết nối chat trực tiếp cũng đóng. Hồ sơ gia sư tạm ẩn khỏi danh sách trên thời gian khóa. Phiên cũ không hoạt động trở lại sau khi mở khóa; cần đăng nhập mới.
5. **Khiếu nại:** tại màn hình đăng nhập, nhập đúng mật khẩu để thấy mã vụ việc, lý do, thời hạn và mục gửi khiếu nại. Mỗi quyết định còn hiệu lực nhận một khiếu nại trong 30 ngày. Người kiểm duyệt vào tab **Khiếu nại** để phản hồi. Chấp nhận chỉ mở khóa nếu đó vẫn là quyết định đang áp dụng cho tài khoản. Khi hết hạn khóa tạm, hệ thống tự mở; trường hợp hệ thống vừa bật lên, tài khoản cũng có thể đăng nhập lại sau khi đối chiếu thời hạn.
6. **Cảnh cáo:** tài khoản vẫn hoạt động; lời cảnh cáo xuất hiện trong **Thông báo** dưới nhóm An toàn tài khoản.

## Phạm vi và dữ liệu

- Chỉ quản trị cấp cao và quản trị được cấp quyền An toàn có thể đọc hàng chờ, bằng chứng và xử lý. Không thay đổi trạng thái tài khoản quản trị từ mục này.
- Báo cáo gắn với mã hồ sơ, buổi học hoặc cuộc trò chuyện. Khi báo cáo một tin, máy chủ kiểm tra người báo cáo thuộc cuộc trò chuyện và tác giả tin là đối phương. Chỉ tham chiếu đúng tin gốc; nếu tin gốc không còn, không sao chép sang kho bằng chứng riêng.
- Khóa tài khoản không xóa hoặc tự hủy lịch, đổi kết quả buổi học, sửa học phí, thu tiền, hoàn tiền hay đối soát. Xử lý lịch và giao dịch còn mở ở phân hệ tương ứng.
- Quyết định và xử lý khiếu nại được ghi nhật ký. Thông báo nội bộ và thông tin khi đăng nhập đều không gửi email ra ngoài.
- Không dùng tài khoản hoặc hội thoại thật để trình diễn. Kiểm thử tự động thuộc môi trường demo cách ly.
