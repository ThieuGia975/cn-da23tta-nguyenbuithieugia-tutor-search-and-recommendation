# LearnBridge v4.8 – hồ sơ kiểm thử

Bản v4.8 được cập nhật từ TutorConnect v4.7.1. Các kiểm tra dưới đây chạy trên Node.js, MariaDB và Chromium trong môi trường cô lập với dữ liệu hư cấu, không kết nối CSDL của sinh viên. Chưa xác nhận chạy trên Windows/Docker Desktop/MySQL 8.4 hoặc triển khai công khai.

| Nhóm | Kết quả |
| --- | --- |
| Cấu hình cũ | compose.yaml, compose.demo100.yaml, schema.sql, seed.sql, auth.ts, private-objects.ts, định dạng backup: không đổi so với v4.7.1 |
| Khởi tạo | Schema tạo bảng không có người dùng; seed tạo 19 người dùng, 10 môn, 12 gia sư; đối chiếu số dòng bảng nền trước đây khớp |
| Backend unit | 31/31 kiểm thử cũ đạt |
| Thương hiệu | Manifest, biểu tượng, tiêu đề SEO và trang ngoại tuyến; 15 trang công khai ở 1440px sáng và 390px tối; dashboard học viên, gia sư, quản trị ở hai kích thước đạt kiểm tra |
| Smoke | Danh mục, tìm kiếm/gợi ý, trợ lý, xác thực, hồ sơ, đặt lịch, tin nhắn, thông báo, quản trị, hủy yêu cầu đạt |
| Học liệu | Kiểm tra ảnh/video, quyền truy cập, Range, duyệt lại và xóa, liên kết cũ đạt |
| Bảo mật cũ | 25 nhóm xác thực, XSS và clickjacking đạt; không khẳng định an toàn tuyệt đối |

Ảnh minh chứng trong v48-evidence được chụp từ chương trình chạy ở môi trường kiểm thử. Các số liệu trong ảnh là dữ liệu kiểm thử chức năng, không phải kết quả học tập hoặc đánh giá chất lượng gia sư thực tế. Mọi điểm số trong bản nâng cấp được gia sư nhập theo buổi, không tự sinh dữ liệu kết quả trong DB người dùng.

## Kiểm thử mới: tiến độ và kết quả học tập

- 7/7 nhóm API đạt: xác thực và chỉ đánh giá buổi đã hoàn thành; điểm theo phạm vi hồ sơ/ngày (0 khác chưa chấm); thống kê nhật ký và bài tập; CRUD mục tiêu và lọc môn chỉ có mục tiêu; rút đồng ý/xóa dữ liệu đúng hồ sơ con; migration lặp; hoàn thành bài đã ghi danh, cô lập tài khoản/khóa học.
- 3/3 nhóm Chromium đạt ở lượt kiểm tra cuối: gia sư sửa kết quả từ trình duyệt điện thoại tối và đổi chu kỳ biểu đồ; học sinh vào trang từ Tổng quan, thấy điểm đã cập nhật, hoàn thành mục tiêu, in PDF; đánh dấu bài học rồi tải lại và đối chiếu báo cáo khóa học. 
- Sau khi xác định checkbox có thể tạm quay lại giá trị cũ trong lúc chờ mạng, đã sửa cập nhật hiển thị ngay, khôi phục nếu API lỗi và đồng bộ theo dữ liệu máy chủ. Build frontend cuối và kiểm thử lại đạt.
- Mẫu PDF trong v48-evidence được lưu từ chính trang báo cáo với fixture kiểm thử, dữ liệu không đại diện người học thật. Công cụ in PDF của trình duyệt, không gửi báo cáo tự động.
