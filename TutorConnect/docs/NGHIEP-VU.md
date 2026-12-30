# Nghiệp vụ và kiểm thử

## Kịch bản demo

1. Khách tìm “Toán” tại Trà Vinh, xem học phí theo môn và so sánh gia sư. Dùng trợ lý tiếng Việt với câu “Tôi cần tìm gia sư dạy Toán ở Trà Vinh”. Nếu không có kết quả khớp, xem nhóm cùng môn hoặc cùng khu vực được ghi nhãn riêng. Gợi ý cá nhân theo hồ sơ, mục tiêu, yêu thích và lịch sử xem phụ thuộc vào lựa chọn quyền riêng tư.
2. Học sinh `hocsinh001@tc100.test` mở học liệu của lớp Toán đã xác nhận. Môn Vật lý của cùng gia sư không được mở chỉ vì hai người đã có lớp Toán. Thử xem lịch, thông báo, trao đổi và học phí mẫu.
3. Gia sư `giasu001@tc100.test` vào Hồ sơ & lịch rảnh để xem mức 120.000₫/60 phút môn Toán và 160.000₫/60 phút môn Vật lý. Tạo bản nháp học liệu, chọn môn, miễn phí hoặc chỉ cho lớp đã đăng ký, sau đó gửi duyệt. Nút đăng xuất nằm ở đầu trang cả khi thanh bên thu gọn.
4. Quản trị `admin@tc100.test` xem biểu đồ từ dữ liệu DB, mở hàng chờ duyệt hồ sơ và nội dung. Ảnh minh chứng và tệp chat riêng chỉ xem với quyền phù hợp. Không tải ảnh giấy tờ thật lên môi trường demo.

## Quy tắc cần lưu ý

- Đặt buổi lẻ hoặc gói theo tuần, có kiểm tra trùng lịch và hạn giữ chỗ. Giá của môn tại lúc đặt được lưu theo buổi; cập nhật bảng giá không thay đổi báo giá cũ. Học thử có chính sách giá riêng.
- Học liệu miễn phí phải được duyệt trước khi công khai. Học liệu riêng cần đúng người học (hoặc hồ sơ con), gia sư, môn, và buổi đã xác nhận hoặc hoàn thành. Chủ bài kiểm tra vẫn phải cấu hình quyền và thu bài ở dịch vụ bên ngoài; TutorConnect không chấm điểm bài kiểm tra ngoài.
- Các mục học phí, doanh thu, hoàn tiền và đối soát Demo100 chỉ mô phỏng. Google Workspace không bật sẵn. Demo100 tắt tiến trình nhắc lịch nền; các bản ghi mẫu vẫn hiển thị.
- Tìm kiếm áp dụng điều kiện bắt buộc trước, sau đó gợi ý xếp theo điểm phù hợp và giải thích lý do. Python là tùy chọn. Dữ liệu demo dùng kiểm thử chức năng, không chứng minh độ chính xác trên người dùng thật.

## Chạy kiểm thử

Node.js 22. Từ thư mục `TutorConnect`:

```powershell
npm --prefix backend ci
npm --prefix backend test
npm --prefix frontend ci
npm --prefix frontend run build
```

`tests/demo100-api.py` nhận URL web Demo100 vừa khởi tạo. Các kịch bản API như `tests/smoke.py`, `tests/subject-pricing.py` và `tests/scoped-learning.py` có thể thay đổi bản ghi: chỉ chạy với CSDL thử nghiệm dùng một lần. Cấu hình CI tại `.github/workflows/ci.yml`. Kiến trúc: trình duyệt → Express API → MySQL; kho tệp riêng và các dịch vụ tích hợp nằm sau API.
