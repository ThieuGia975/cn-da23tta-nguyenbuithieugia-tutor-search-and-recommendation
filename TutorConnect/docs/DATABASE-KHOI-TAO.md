# Khởi tạo cơ sở dữ liệu v4.7.1

- `database/schema.sql`: các lệnh CREATE TABLE, ALTER TABLE và ràng buộc cấu trúc nền. Không chứa INSERT, UPDATE hoặc DELETE dữ liệu.
- `database/seed.sql`: các lệnh INSERT, UPDATE và thiết lập dữ liệu mẫu, bao gồm danh mục, tài khoản, gia sư, yêu cầu học, nhận xét và dữ liệu biểu đồ. Không chứa CREATE/ALTER/DROP.
- `database/demo100.mjs`: tùy chọn, phục vụ compose.demo100.yaml; không phải SQL khởi tạo của bản thường.

Docker bind mount schema.sql thành 01-schema.sql và seed.sql thành 02-seed.sql trong /docker-entrypoint-initdb.d. MySQL xử lý theo thứ tự tên khi khởi tạo volume trống. Những cột và bảng mở rộng của TutorConnect v3+ tiếp tục được tạo khi backend khởi động. Không nhập hai file SQL vào DB hiện có.

Tệp init.sql đã được bỏ; nội dung SQL của nó được chuyển nguyên thứ tự vào hai tệp tương ứng. CI cũng nạp schema trước, seed sau. Không đổi bảng, khóa, dữ liệu, cổng, tên project hoặc volume.

Kiểm thử trong MariaDB cô lập: schema.sql tạo bảng, chưa có người dùng; seed.sql nạp 19 người dùng, 10 môn học, 12 gia sư và toàn bộ dữ liệu gốc. Danh sách bảng và số dòng từng bảng nền khớp khi chạy init.sql cũ trên CSDL tham chiếu riêng. Backend tự nâng cấp schema, health và smoke API chức năng đều đạt. Chưa kiểm thử Docker Desktop/MySQL 8.4 trên Windows của người dùng.
