# Khóa học và nhóm học · TutorConnect v4.0

Buổi học đặt theo lịch, học liệu thử và khóa học là ba mục khác nhau. Khóa học có nội dung theo từng bài, học phí của cả khóa và danh sách học viên riêng. Nhóm học là không gian trao đổi; tham gia nhóm không thay thế việc đăng ký hoặc thanh toán khóa học.

## Trình diễn trên máy cá nhân

1. **Gia sư đã duyệt** → **Khóa học**. Chọn môn trong hồ sơ, nhập tên, mô tả, đơn giá VND và các bài theo trình tự. Chọn bài xem thử nếu cần, lưu nháp, gửi duyệt. Có thể tạo khóa miễn phí với giá 0.
2. **Quản trị cấp cao / Duyệt nội dung** → **Duyệt khóa học**. Xem bản gửi duyệt và quyết định công khai hoặc từ chối kèm lý do. Khóa chỉ xuất hiện tại **Khóa học** trên trang công khai khi đã duyệt và gia sư còn đủ điều kiện.
3. **Học sinh/phụ huynh** → **Khóa học**. Xem bài thử, chọn đăng ký miễn phí hoặc chọn cách thanh toán mô phỏng. Bài riêng chỉ trả nội dung và link cho tài khoản đã ghi danh hoặc gia sư sở hữu (quản trị xem bản gửi duyệt qua chức năng riêng).
4. **Gia sư** → **Nhóm học**. Tạo theo môn mình dạy hoặc theo khóa học đã công khai của mình. Nhập đúng email tài khoản học sinh. Với nhóm theo khóa học, học sinh phải ghi danh khóa đó trước. Thông báo chỉ gửi trong ứng dụng.
5. **Học sinh** → **Nhóm học**. Chấp nhận lời mời để đọc và chat. Để demo thời gian thực, mở hai trình duyệt/hồ sơ Chrome riêng để giữ hai phiên đăng nhập, không chạy Docker lần hai. Gia sư có thể đăng link tài liệu HTTPS và yêu cầu/bài tập có hạn nộp. Link tài liệu vẫn theo quyền của bên lưu trữ; TutorConnect không cấp quyền ở dịch vụ ngoài.
6. Thành viên có thể báo cáo từng nội dung. **Quản trị cấp cao / An toàn** → **Báo cáo nhóm học** để xem đúng mục được báo cáo, ghi lý do và quyết định ẩn hoặc bác báo cáo. Không có màn hình đọc toàn bộ lịch sử chat riêng của nhóm.

Lưu trữ khóa học dừng đăng ký mới và hủy các lệnh đang chờ, nhưng không tước học liệu của người đã ghi danh. Xóa thành viên khỏi nhóm không hủy ghi danh khóa học.

## Giới hạn thanh toán

- `PAYMENT_MODE=demo`: lệnh chuyển khoản có mã nhận tiền mô phỏng, nội dung/mã giao dịch duy nhất và số tiền VND từ máy chủ. Chỉ xác nhận mô phỏng khi trùng dữ liệu lệnh của tài khoản. Đây **không phải số tài khoản ngân hàng**.
- Chọn thanh toán demo thông thường nếu không cần dùng mã. Với buổi học, cấu hình VNPAY Sandbox cũ vẫn là lựa chọn thử riêng. Khóa học chưa giao dịch qua VNPAY Sandbox.
- Không nhập dữ liệu ngân hàng thật, không chuyển tiền thật. Không có cấp tài khoản ảo thật, webhook ngân hàng hay tự động đối soát tiền thật. Việc đối soát thu nhập buổi học hiện có không mặc nhiên bao gồm doanh thu khóa học.
- Mặc định khoản thanh toán khóa học được lưu với đúng học phí khi xác nhận và không mở khóa nếu giao dịch hết hạn, bị hủy hay sai thông tin.

## Cập nhật
Giữ nguyên `.env`, volume và dự án Compose ở cổng 8080. Các bảng khóa học và nhóm học được tạo bổ sung khi web khởi động. Không nhập lại `database/schema.sql và database/seed.sql` và không xóa volume. Xem `START-HERE.txt` ngoài thư mục TutorConnect.
