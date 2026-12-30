# LearnBridge · Thương hiệu mới từ v4.8

Tên giao diện của nền tảng đã đổi từ TutorConnect thành LearnBridge. Logo sử dụng nét mở của quyển sách và nhịp cầu, giữ màu xanh chủ đạo #0061ef và điểm nhấn vàng #ffce00 từ bộ giao diện hiện có. Biểu tượng SVG và PNG được lưu cục bộ; không sử dụng logo thương hiệu khác.

- Tên, logo ở điều hướng công khai, footer và thanh bên các vai trò.
- Tên cổng đăng nhập, trợ lý, điều khoản, thư xác thực, tiêu đề hồ sơ gia sư, manifest và trang ngoại tuyến.
- Tệp khôi phục 2FA và báo cáo tải xuống có tên LearnBridge; mã TOTP của tài khoản đã đăng ký vẫn hoạt động, không cần đăng ký lại chỉ vì đổi tên. Ứng dụng Authenticator có thể vẫn hiện nhãn TutorConnect với mục đã lưu trước đây.
- Google Tasks/Drive: giữ các tài nguyên cũ đã liên kết qua ID. Nếu tạo mới, dùng tên LearnBridge; các tài nguyên cũ không tự bị đổi tên hoặc di chuyển.

## Tương thích dữ liệu

Không đổi tên thư mục kỹ thuật `TutorConnect`, tên dự án Docker Compose `tutorconnect-v37`, volume `data_v2`, `private_objects`, cấu hình DB, cổng 8080, JWT audience, cookie, định danh lưu trữ cục bộ hoặc định dạng gói sao lưu. Việc giữ các tên kỹ thuật cũ giúp bản cập nhật tiếp tục dùng đúng dữ liệu và không mở thêm một hệ thống mới.

Không đổi tự động tên người dùng, lịch sử giao dịch hoặc văn bản do người dùng gửi, và không xóa dữ liệu hiện có. Các hình chụp trong hồ sơ kiểm thử phiên bản cũ vẫn giữ nguyên đúng trạng thái khi kiểm thử.

Tên đề tài báo cáo chuyên ngành vẫn là “Xây dựng hệ thống hỗ trợ tìm kiếm và gợi ý gia sư cho học sinh”. LearnBridge là tên hiển thị sản phẩm, chưa xác minh đăng ký nhãn hiệu/tên miền.
