# LearnBridge v4.9.1 — Sửa bố cục giao diện

Bản vá này giữ nguyên mã nghiệp vụ v4.9, bộ dữ liệu thực nghiệm, API, cơ sở dữ liệu, cấu hình Docker và cổng 8080.

## Các thay đổi

| Vị trí | Trước | Sau |
| --- | --- | --- |
| Tiến độ học tập (học sinh/phụ huynh và gia sư) | Nhãn ngày dài hơn độ rộng cột tuần; chồng chữ khi có nhiều kỳ. | Cột rộng ít nhất 76 CSS px, ngày/tháng và năm tách hai dòng, nền lưới ngang nhẹ, cuộn trong biểu đồ; bảng giữ ngày đầy đủ. Áp dụng cả biểu đồ điểm từng ngày. |
| Đăng nhập/đăng ký, kể cả quản trị | Khối ảnh bị kéo xuống đáy do cột giới thiệu giãn theo form. | Khối giới thiệu tự co theo nội dung, khoảng cách giữa chữ và ảnh 16–28 px trên desktop, padding đều; màn hình nhỏ vẫn ưu tiên form. |
| Gia sư nổi bật, tìm kiếm, gợi ý | Vùng ảnh và thông tin thiếu đường bao phân biệt. | Viền rõ, bo 12 px, vùng ảnh có đường ngăn; ảnh 4:3; chữ viết tắt tên trên nền xanh nhạt khi chưa có ảnh. Nút trên thẻ trang chủ căn về đáy. |

Ảnh thật của gia sư đang có trong hệ thống không bị thay thế. Giao diện sáng/tối sử dụng các token màu cũ.

## Kiểm thử

- Kiểm tra frontend TypeScript/Vite build thành công trong môi trường Linux.
- Kiểm thử tích hợp API tiến độ trên DB giả lập riêng: 7 nhóm đạt (phân quyền, phạm vi hồ sơ, nhật ký, mục tiêu, lưu trữ, thu hồi đồng ý và tiến độ khóa học).
- Chromium: 5 trang đăng nhập/đăng ký và thẻ gia sư ở trang chủ, tìm kiếm, gợi ý; 320/390/1280/1440 CSS px, có cả chế độ sáng và tối.
- Biểu đồ học sinh và gia sư: 90 và 366 ngày, tuần/tháng; đo biên nhãn với từng cột, kiểm tra cuộn ngang trong khung và không làm tràn trang. Biểu đồ điểm theo ngày dùng cùng cơ chế.
- Kết quả trong `docs/v491-evidence/test-results.txt`; ảnh minh họa là dữ liệu thử nghiệm, không phải hồ sơ thực tế.
- Chưa chạy trên Docker Desktop Windows của người dùng.

## Cập nhật bản v4.9 đã chạy

Sao lưu mã nguồn đã sửa cục bộ. Giải nén bản mới vào một chỗ riêng, chép đè **chỉ** bốn file sau vào đúng thư mục bản v4.9 đang chạy:

- `frontend/src/LearningProgress.tsx`
- `frontend/src/ui-learning-progress.css`
- `frontend/src/ui-headspace.css`
- `frontend/public/sw.js`

Nếu chưa có tùy chỉnh mã nguồn, có thể dùng cả thư mục bản mới, nhưng giữ file `.env` hiện có và không xóa volume Docker. Thao tác ở thư mục có `compose.yaml`, giữ port 8080.

```powershell
docker compose up -d --build
```

```powershell
docker compose ps
```

Mở http://localhost:8080 và dùng Ctrl+F5. Không cần xóa database, không chạy `docker compose down -v`.
