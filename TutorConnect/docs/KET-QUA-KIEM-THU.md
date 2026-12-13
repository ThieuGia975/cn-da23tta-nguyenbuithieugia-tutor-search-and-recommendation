# Kết quả kiểm thử bản bàn giao

| Kiểm tra | Kết quả / phạm vi |
|---|---|
| TypeScript và Vite | Backend biên dịch, frontend build production thành công. |
| OOP | 4 kiểm thử TypeScript đạt: trạng thái đặt lịch, hủy, lịch theo giờ Việt Nam, và xếp hạng có lý do. |
| Python | 6 kiểm thử module gợi ý đạt. Thử nhánh Express gọi FastAPI qua HTTP với dữ liệu demo và nhận `strategy=python-content`. |
| API với dữ liệu | Nạp schema, bổ sung cột/bảng và seed vào MariaDB 11.8 cục bộ. Kiểm tra đăng nhập ba vai trò, hồ sơ/ảnh, tìm kiếm, gợi ý, trợ lý, giờ trống, chặn yêu cầu trùng, nhận/hủy, đánh giá và ẩn đánh giá, chat, thông báo và CRUD danh mục. |
| Giao diện | Chromium ở 390 px và 1440 px với API thật: trang chủ, tìm kiếm, gợi ý, hồ sơ, trợ lý và khu vực của cả ba vai trò. Không ghi nhận tràn ngang cấp trang hoặc lỗi JavaScript trong các màn hình kiểm tra. |
| Docker | Kiểm tra cấu hình Compose cho cả profile Python. Chưa chạy container MySQL 8.4 hay Docker Desktop trên Windows trong môi trường kiểm thử. |
| Cloud | Chưa xuất bản. `render.yaml` là cấu hình tham khảo, cần kết nối MySQL và biến môi trường. |

Các test không gửi thông báo ra email hoặc số điện thoại. Chỉ sử dụng tài khoản và cơ sở dữ liệu demo riêng; bản PHP và dữ liệu người dùng không bị sửa.

## Bản v2.1
- Build TypeScript/Vite và smoke test cũ: đạt.
- API với MariaDB demo: so sánh đúng thứ tự, ẩn hồ sơ chưa duyệt; chặn người ngoài, tự duyệt và tạo đề xuất trùng; từ chối/rút được; xung đột giữ nguyên lịch cũ; sau khi chấp nhận lịch cập nhật và notification xuất hiện; hủy buổi làm đề xuất hết hiệu lực.
- Chromium với API thật, rộng 390 px và 1440 px: bảng chọn/lọc so sánh và lịch sử đổi lịch hoạt động, không tràn ngang cấp trang.
- Đã kiểm tra cấu hình Docker Compose. Chưa thao tác trên DB của người dùng hoặc chạy Docker Desktop Windows cho v2.1.

## Bản v2.2
- Build backend/frontend thành công. 7 test TypeScript đạt, gồm chữ ký VNPAY, kiểm tra tham số, số tiền và trạng thái.
- MariaDB demo: kiểm thử thêm/sửa/xóa ghi chú, từ chối truy cập ghi chú của tài khoản khác, thông báo khi đặt và nhận lịch, cùng thanh toán demo thất bại → thử lại → thành công. Kiểm tra giao dịch đang chờ được dùng lại và lịch sử lưu đúng tài khoản.
- Kiểm tra thanh toán sandbox cục bộ bằng callback ký với khóa giả: kiểm tra số tiền và không ghi trùng khi nhận lại callback, không gọi cổng thật.
- Chromium dùng API thật ở 390 px và 1440 px: hai dashboard, chuông thông báo, tạo ghi chú từ giao diện và trang lịch sử thanh toán. Ảnh trong `docs/previews/` chụp bản demo trên máy tính.
- Kiểm tra cấu hình Compose. Chưa gửi giao dịch tới VNPAY Sandbox thật, chưa chạy trên Docker Desktop Windows của bạn, chưa thay đổi dữ liệu đang dùng.
