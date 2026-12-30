# TutorConnect v4.5 – Tải ảnh và video học liệu

## Quy trình nghiệp vụ

1. Gia sư vào **Học liệu & bài kiểm tra** (/tutor/learning), chọn **Ảnh học liệu** hoặc **Video bài giảng**. Video mặc định chọn **Tải video từ thiết bị**; có thể đổi sang **Dùng liên kết video** như trước.
2. Nhập tiêu đề, môn đang dạy (bắt buộc nếu dành cho lớp đã đăng ký), mô tả, chế độ miễn phí công khai hoặc chỉ dành cho lớp đã đăng ký. Chọn tệp từ máy, kiểm tra khung xem trước và gửi duyệt.
3. Quản trị cấp cao hoặc quản trị được giao quyền duyệt hồ sơ/học liệu vào **Duyệt nội dung → Học liệu & khóa học thử** (/admin/media), xem trực tiếp ảnh hoặc phát video, sau đó duyệt/từ chối. Chỉ duyệt nội dung phù hợp và có quyền sử dụng.
4. Ảnh/video công khai chỉ xuất hiện sau khi nội dung và gia sư đều được duyệt, tài khoản gia sư đang hoạt động. Xem ở /library (có bộ lọc ảnh/video) và hồ sơ gia sư.
5. Học viên/phụ huynh mở **Học liệu & bài kiểm tra**, chọn đúng hồ sơ học, gia sư và môn đã có yêu cầu accepted/completed. Máy chủ kiểm tra lại quyền khi mở từng tệp, kể cả khi sao chép URL. Hồ sơ con đã rút đồng ý không được truy cập học liệu riêng. Nội dung công khai vẫn có thể xem công khai.
6. Gia sư sửa tiêu đề/mô tả/môn/phạm vi hoặc thay tệp: nội dung quay lại chờ duyệt. Sửa có thể giữ nguyên tệp đã lưu. Xóa nội dung làm mất quyền truy cập ngay; tệp cũ được đưa vào hàng đợi dọn dẹp của máy chủ.

## Phạm vi tệp và giới hạn

- Ảnh tĩnh JPEG, PNG, WebP: tối đa 5 MiB đầu vào; kiểm tra giải mã, kích thước và chuẩn hóa WebP, cạnh tối đa 2.000 px, bỏ metadata ảnh. Không nhận SVG, GIF, HTML.
- Video MP4 hoặc WebM: tối đa 25 MiB, kiểm tra định dạng container cơ bản trên máy chủ; phát bằng trình phát gốc của trình duyệt và hỗ trợ Range. Nên xuất MP4 H.264/AAC hoặc WebM VP8/VP9 phù hợp trình duyệt. Không chuyển mã video, không quét virus hoặc DRM; kiểm tra nội dung trước duyệt. Không dùng cho video dài dung lượng lớn.
- Giới hạn đã có: 12 nội dung/gia sư. Để có nhiều ảnh/video, đăng nhiều mục học liệu. Khóa học mẫu nhiều video liên kết và bài kiểm tra liên kết ngoài vẫn giữ nguyên; bản này bổ sung tải trực tiếp cho từng mục ảnh/video, không thay đổi mô-đun khóa học bán theo bài.
- Tất cả học liệu chỉ đăng nội dung có quyền sử dụng. Không tải giấy tờ, dữ liệu trẻ em hoặc nội dung riêng tư của người khác vào thư viện công khai.

## Hiện thực

- Migration bổ sung: tutor_media.Kind thêm image; UploadKey CHAR(36), UploadMime VARCHAR(32), UploadBytes INT UNSIGNED; các dòng URL cũ vẫn hoạt động. private_object_cleanup.kind thêm learning.
- Metadata chứa loại, tiêu đề, chủ sở hữu, phạm vi, môn, trạng thái duyệt. Tệp được lưu AES-256-GCM tại vùng private_objects hiện có, không đặt trong frontend/public và không lưu Base64 trong MySQL. Giữ nguyên khóa mã hóa PRIVATE_OBJECT_KEY hoặc khóa local trong volume.
- API POST /api/tutor/media-upload và PUT /api/tutor/media-upload/:id: application/octet-stream, 4 byte big-endian độ dài JSON metadata, JSON UTF-8, rồi byte tệp. Giới hạn kích thước tại router, kiểm tra role và môn, dữ liệu lưu đồng bộ với bản ghi qua transaction, dọn tệp cũ qua hàng đợi. API JSON cũ vẫn dùng cho link hoặc sửa metadata (keepUpload:true).
- GET/HEAD /api/media/:id/file?childId=... áp dụng kiểm tra quyền, MIME an toàn, no-store và hỗ trợ một byte range. Chủ sở hữu và admin vetting/super được xem nội dung chờ duyệt. Không cung cấp khóa lưu trữ qua danh sách API.
- Thiết kế thử nghiệm dùng bộ đệm có giới hạn, không phải dịch vụ video quy mô lớn. Cần lưu trữ đối tượng + streaming/chuyển mã/kiểm duyệt tự động nếu triển khai diện rộng. Người dùng có quyền xem vẫn có thể lưu bản sao; không tuyên bố chống sao chép tuyệt đối.

## Cập nhật từ v4.4 trên Windows

Sao lưu mã nguồn, CSDL và volume private_objects (kể cả khóa local). Chép đè backend/src và frontend/src từ ZIP vào đúng thư mục đang chạy. Giữ .env, compose.yaml, database và volume. Không import lại schema.sql và seed.sql, không xóa volume, không chạy hai bản song song. Trong PowerShell, chạy `docker compose up -d --build web`, mở http://localhost:8080, Ctrl+F5.

Kiểm thử trên dữ liệu giả lập độc lập: `tests/learning-upload.py`, `tests/learning-upload-browser.py`. Các test dành cho DB thử nghiệm, không chạy trên dữ liệu của người dùng. Môi trường kiểm thử là MariaDB/Node/Chromium cục bộ; chưa kiểm thử lại trên Windows/Docker Desktop của Gia.
