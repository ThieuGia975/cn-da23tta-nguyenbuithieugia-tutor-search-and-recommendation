# Giao diện v4.2

Nguồn thiết kế là **Skillshare — creative momentum in loops** từ file design.md mới nhất. Bản này thay thế chủ đề Stripe của v4.1. Tên hệ thống, nội dung nghiệp vụ và dữ liệu vẫn là TutorConnect.

- Giao diện sáng: chương trắng/xám nhạt, sân khấu tìm kiếm và nhận xét nền đen, nút chính mint `#55da9b`, trạng thái chọn cyan `#24c2f2`, chữ xanh đậm `#002333`.
- Trang chủ dùng tiêu đề đậm, dải nét gradient, lưới nội dung có hình và nhận xét. Trang tìm kiếm, học liệu, hồ sơ và các khu học viên, gia sư, quản trị dùng chung bảng màu và thành phần; không bổ sung nội dung trang trí vào trang nghiệp vụ.
- Giao diện tối đặt chữ sáng trên các bề mặt xanh than/đen; vẫn giữ mint cho nút chính và cyan cho điểm nhấn. Đổi chế độ trên thanh đầu trang; hệ thống nhớ lựa chọn trong trình duyệt và dùng chế độ của thiết bị nếu chưa chọn.
- GT Walsheim Pro không được đóng gói. DM Sans là font thay thế trong tài liệu, với Be Vietnam Pro cho ký tự tiếng Việt khi cần.
- Token và cách phối sáng/tối nằm ở `frontend/src/ui-design.css` và `frontend/src/ui-theme.css`. `frontend/public/theme-init.js` áp dụng chế độ trước khi ứng dụng vẽ.

Không coi số lượt kiểm tra giao diện là chứng nhận khả năng tiếp cận hoặc bằng chứng triển khai trên máy Windows của người dùng.
