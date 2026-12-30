# LearnBridge v4.9.2 — Nộp bài và quản lý bài tập theo môn

## Nghiệp vụ

1. Sau buổi học hoàn thành, gia sư tạo nhật ký, nhập tên bài tập và hạn nộp (không bắt buộc).
2. Sau khi lưu nhật ký, phần Bài tập cho phép tải lên một tệp đề bài. Có thể thay hoặc gỡ tệp khi chưa nộp bài; đề và bài làm được tải xuống qua API riêng.
3. Học sinh/phụ huynh mở **Bài tập của tôi** hoặc nhật ký buổi học, chọn một tệp bài làm và nhập lời nhắn/câu trả lời. Có thể nộp câu trả lời bằng chữ không kèm tệp. Hệ thống ghi thời điểm, lượt nộp và trạng thái nộp trễ theo ngày Việt Nam (hết ngày hạn nộp).
4. Gia sư nhận thông báo mở đúng bài tập ở **Quản lý bài tập**. Danh sách có thống kê, bộ lọc môn học, người học, trạng thái, phân trang 20 bài. Có thể mở nhật ký và tải đúng bài làm, chấm điểm 0–10 hoặc nhận xét, hoặc yêu cầu làm lại (có lý do).
5. Học sinh thấy điểm/nhận xét; khi làm lại, bản nộp hiện tại thay thế bản cũ, tăng lượt nộp và xóa điểm/nhận xét cũ để chấm lần mới. Không lưu lịch sử từng tệp cũ; tải lại theo trạng thái mới. Chỉ bài được gia sư xác nhận hoàn thành được tính vào chỉ số bài hoàn thành trong Tiến độ. Điểm bài tập trung bình tính riêng trên các bài hoàn thành có điểm, không làm thay đổi điểm đánh giá buổi học.
6. Bản ghi cũ chỉ đánh dấu đã nộp vẫn hiển thị rõ chưa có tệp. Nếu trạng thái vẫn đang chờ chấm và chưa có nội dung nộp, học sinh có thể bổ sung tệp.

## Trạng thái

`assigned` → `submitted` → `done` hoặc `redo` → `submitted`.

Quá hạn là trạng thái dẫn xuất từ hạn nộp và trạng thái cần nộp/làm lại; nộp trễ được lưu trên lần nộp hiện tại. Không tự động từ chối nộp trễ, gia sư vẫn được chấm. Điểm không bắt buộc, yêu cầu nhận xét hoặc điểm khi xác nhận, bắt buộc lý do khi yêu cầu làm lại.

## Thiết kế và triển khai

- `lesson_logs.RequestID` (1) — (0..1) `homework_details.request_id`. Nhật ký chứa bài tập, hạn nộp, trạng thái; bản mới bổ sung metadata đề bài, bài làm, lần nộp, thời điểm, trễ hạn, điểm và nhận xét. `tutor_requests.SubjectID` xác định môn học; không lấy môn từ tệp hay dữ liệu do học sinh gửi.
- MySQL runtime migration `ensureHomework()` tạo bảng mới khi server khởi động; không sửa/xóa bảng cũ, không chạy lại seed. Các giao dịch ghi khóa buổi học/nhật ký và kiểm tra lượt nộp khi chấm.
- `backend/src/homework.ts`: danh sách, bộ lọc, giao tệp, nộp bài, chấm và tải. `homework-files.ts`: kiểm tra kích thước và định dạng.
- `frontend/src/Homework.tsx`: mục độc lập và panel dùng lại trong nhật ký; `LearningProgress.tsx`: kết quả bài tập và liên kết sang bài tập. Thông báo loại `homework` dẫn tới đúng booking.
- Tệp PDF, DOCX, XLSX tối đa 10 MiB; JPEG, PNG, WebP tĩnh tối đa 5 MiB được xác thực và chuyển sang WebP, giới hạn 24 triệu pixel. Office kiểm tra thư mục ZIP, giới hạn số mục/kích thước khai báo, không nhận macro, ActiveX, tệp đính nhúng hoặc ZIP chung. PDF kiểm tra dấu hiệu định dạng. Không phải trình quét mã độc/không bảo đảm tài liệu mở ngoài trình duyệt an toàn.
- Kho riêng được mã hóa AES-GCM (volume private_objects hiện hữu), tên lưu là UUID; không trả khóa lưu trữ. Tất cả tải xuống dùng Content-Disposition attachment, no-store, nosniff và kiểm tra cookie của đúng gia sư hoặc học sinh/phụ huynh gắn với buổi học; không cấp quyền truy cập nội dung cho admin hay người học khác cùng môn. Thu hồi đồng ý hồ sơ con chặn ngay đọc/tải; yêu cầu xóa hồ sơ được xử lý xóa metadata và đưa tệp vào hàng đợi xóa kho. Khi thay tệp, đối tượng cũ được đưa vào hàng đợi xóa nền. Bản sao tải về và sao lưu phải quản lý riêng.

## Cài đặt

Sao lưu thư mục và dữ liệu hiện tại. Giải nén mã nguồn mới, giữ `.env` và volume hiện tại. Dùng cùng cấu hình cổng 8080. Tại thư mục có compose.yaml:

```powershell
docker compose up -d --build
```

Kiểm tra `docker compose ps`, mở http://localhost:8080, Ctrl+F5. Không sử dụng down -v hoặc xóa volume. Cài mới dùng schema.sql và seed.sql như trước; cần giữ cả private_objects và khóa khi sao lưu.

## Kiểm thử thực tế (môi trường riêng)

Xem `docs/v492-evidence`. Tệp mẫu có nội dung giả lập, không phải bài của người học thật. 

- Backend/frontend build với Node.js 22, npm 10 ở Linux; bản frontend cuối thêm aria-label cho bộ lọc, build lại thành công.
- 37/37 unit tests, 5 nhóm API bài tập và 3 nhóm trình duyệt Chromium đều đạt. Cùng một gia sư/học sinh, dùng Toán và Vật lý, hai tệp tên giống nhau nhưng nội dung khác nhau: lọc đúng môn, tải đúng nội dung, chấm không ảnh hưởng bài còn lại hay điểm buổi học. Thử thu hồi và xóa hồ sơ con, kiểm tra tệp mã hóa bị xóa.
- 7 nhóm API tiến độ cũ, 3 nhóm bảo mật API v4.9 (CSRF, truy vấn, phân quyền) và 2 nhóm luồng đặt lịch/học phí mô phỏng/nhật ký cũ đạt. Chưa kiểm tra trên Windows Docker Desktop, MySQL 8.4 thực tế của người dùng; kiểm thử riêng dùng MariaDB tương thích.
