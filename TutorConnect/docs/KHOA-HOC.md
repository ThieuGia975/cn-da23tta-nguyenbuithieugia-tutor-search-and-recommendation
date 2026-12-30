# Khóa học có giáo trình

Khóa học là một chương trình theo môn, có danh sách bài học có thứ tự và học phí trọn khóa. Khác lịch học với gia sư, đăng ký khóa học không tự tạo lịch học lẻ, gói buổi học, link Meet, hay khoản quyết toán buổi dạy.

## Trình diễn trên bản demo

1. Gia sư có hồ sơ được duyệt vào **Khóa học → Tạo khóa học**. Chọn môn đã khai báo, nhập học phí nguyên VND (0 là miễn phí), tạo các bài và đánh dấu bài có thể xem trước. Tối đa 10 bài; mỗi bài có nội dung văn bản hoặc liên kết tài liệu HTTPS.
2. Lưu bản nháp rồi **Gửi duyệt**. Quản trị cấp cao hoặc quản trị Duyệt nội dung xem giáo trình ở **Duyệt khóa học**, sau đó duyệt và công khai hoặc từ chối kèm lý do. Gia sư có thể sửa bản nháp và khóa bị từ chối.
3. Học viên vào **Khóa học** công khai. Bài khóa chỉ hiện tiêu đề; máy chủ không gửi nội dung hoặc URL. Bấm đăng ký miễn phí hoặc chọn một trong hai phương thức mô phỏng cho khóa trả phí.
4. Với **Chuyển khoản theo mã**, hệ thống cung cấp mã tài khoản thử, nội dung/mã giao dịch, số tiền cố định và hạn 15 phút. Thử sai số tiền để thấy hệ thống từ chối. Nhập đúng mã tài khoản và số tiền rồi xác nhận thử. Có thể hủy giao dịch đang chờ để chọn **Thanh toán trực tuyến (mô phỏng)**. Không có tài khoản ngân hàng hay giao dịch thật ở hai phương thức của khóa học.
5. Xem lại nội dung tại **Khóa học của tôi**. Giá đã trả được lưu tại thời điểm giao dịch. Sau khi khóa được công khai, gia sư chỉ có thể lưu trữ, không thay giá/nội dung của lượt mua cũ. Lưu trữ đóng đăng ký mới, hủy giao dịch đang chờ, không thu hồi quyền học đã đăng ký. Việc vào nhóm học có quản lý lời mời riêng.
6. Bộ thanh toán buổi học hiện có độc lập với khóa học. Thanh toán khóa học chỉ chạy khi cấu hình `PAYMENT_MODE=demo`; VNPAY Sandbox của buổi học không dùng cho khóa học. Không đưa mã demo vào ứng dụng ngân hàng.

## Thiết kế

Máy chủ khởi tạo các bảng bổ sung `tc_courses`, `tc_course_lessons`, `tc_course_orders` và `tc_course_enrollments` khi chạy. Không nạp lại tệp dữ liệu khởi tạo vào volume đang dùng. Một hàng đăng ký nghĩa là người học đã hoàn tất đăng ký miễn phí hoặc giao dịch mô phỏng; không tạo quyền từ đơn chờ. Máy chủ đối chiếu người dùng, khóa học, mã, phương thức, hạn và số tiền trong giao dịch MySQL. Khóa đã lưu trữ vẫn truy cập được cho học viên cũ.

Kiểm thử API trên DB mẫu dùng `TC_RUN_ISOLATED=1 TC_URL=http://127.0.0.1:33921 node tests/courses-40.mjs`. Chỉ chạy trên bản mẫu riêng vì bài test tạo hồ sơ khóa học và giao dịch thử.
