# Kiểm chứng LearnBridge v4.9

## Kết quả đã chạy

Môi trường tách biệt: Node.js 24, MariaDB, Chromium, dữ liệu kiểm thử riêng, localhost trên máy kiểm thử. Không sử dụng tài khoản thật, khóa thật, dữ liệu trẻ em thật hoặc giao dịch thật.

| Nhóm | Kết quả đã quan sát |
|---|---|
| Biên dịch | TypeScript backend, TypeScript/Vite frontend thành công |
| Unit | 35/35; gồm engine/Strategy, hệ số lịch sử, công thức đo, CF, bảo mật tài khoản, nghiệp vụ |
| Gợi ý | API và trình duyệt: CF mặc định tắt; ngưỡng 3, tương tác trước đồng ý bị loại, đổi thứ hạng đúng, tiêu chí bắt buộc; chế độ criteria không dùng lịch sử, CF, feedback, không cấp fitToken; rút đồng ý, xóa mốc và cold start |
| NLP | Tìm Toán Trà Vinh, phương án gần đúng phân biệt môn/khu vực, ngữ cảnh nhiều lượt, lỗi gõ IELTS và học phí |
| Bảo mật | 25 nhóm hồi quy v4.6 (11 xác thực gồm phiên riêng, 7 XSS, 1 nhóm header 9 route, 6 clickjacking), cộng 3 nhóm CSRF, truy vấn ký tự SQL và phân quyền v4.9 |
| Luồng toàn trình | Tìm → đặt lịch → nhận lịch → chuyển khoản mô phỏng đúng mã/số tiền → xác nhận → ledger → mô phỏng trôi qua thời gian bằng fixture → hoàn thành qua API → bài tập → điểm → đánh giá duy nhất. Học sinh khác không đọc được kết quả. Không chỉnh trạng thái completed trực tiếp để bỏ qua nghiệp vụ. |
| Học phí | Hồi quy trình duyệt: thử sai số tiền, đúng mã, trình gia sư, từ chối/thử lại, xác nhận lặp không nhân doanh thu, mobile; khóa học khóa nội dung đến khi gia sư xác nhận |
| Lớp/khóa/nhóm | API duyệt khóa, nội dung riêng, thanh toán thử, lời mời và chat thời gian thực, gỡ thành viên không mất quyền khóa học đã trả phí |
| Học liệu | Upload ảnh/video, quyền truy cập người đã học theo môn, duyệt lại và xóa, HTTP Range; không khẳng định quét virus/DRM |
| Tiến độ | 7 test API groups: quyền, lọc ngày/hồ sơ, bài tập, mục tiêu, khởi tạo lặp, rút đồng ý/xóa trẻ, bài khóa học |
| Hiệu năng | 40 HTTP samples đo ở 11 và 346 gia sư; C=1 và C=5; không lỗi HTTP trong tập đo. Không phải tải dài hạn. |
| Thực nghiệm | 120 hồ sơ, 552 truy vấn tổng hợp, 3 kịch bản, 5 phương pháp, K=3/5/10. Không phải người dùng thật. |

Các log đã lọc bỏ thông tin DB/host của fixture nằm trong v49-evidence. Kết quả mới không thay thế kết quả nghiên cứu thực tế (chưa thực hiện). Các thử nghiệm security sử dụng canary vô hại trên chính app fixture; không chứng minh không còn lỗ hổng nào.

## Kịch bản demo bảo vệ (một hệ thống, port 8080)

1. **Vấn đề**: nhập nhu cầu học Toán tại Trà Vinh. Đặt môn/khu vực bắt buộc; cho xem tại sao một số hồ sơ không phù hợp bị loại. Chuyển ngân sách hoặc nhập IELTS để minh họa nhu cầu khác.
2. **Gợi ý**: người học mở trang Gợi ý, bật lịch sử và tùy chọn cộng tác nếu muốn. Với tài khoản fixture có ngưỡng đủ, so thứ hạng hybrid và criteria; mở "Vì sao xếp hạng này?" để giải thích base, lịch sử, CF, phản hồi. Nếu chỉ có một người dùng thật thì CF có thể hiển thị thiếu tín hiệu; đây là hành vi đúng. Không tạo tương tác giả rồi mô tả là người dùng thật.
3. **Luồng học**: học sinh đặt lịch → gia sư nhận → học sinh chọn chuyển khoản thử → nhập đúng số tiền → gia sư xác nhận. Kiểm tra mục Học phí và doanh thu chỉ là mô phỏng. Tại dữ liệu buổi đã hoàn thành đúng quyền, gia sư nhập điểm/nhận xét và bài tập; học sinh nhìn điểm/tiến độ và tải học liệu đúng môn.
4. **Vận hành và bảo mật**: admin mở http://127.0.0.1:8080/admin/login, người dùng http://localhost:8080/login. Hai phiên độc lập; demo duyệt hồ sơ, kiểm tra dashboard, đối chiếu một tài khoản không có quyền.
5. **Nghiên cứu**: cho xem bảng NDCG@5, trường hợp dữ liệu thưa và kết quả không thắng chắc. Mở research/README.md và dữ liệu CSV để chứng minh cách tái lập. Trình bày hạn chế đo và kế hoạch kiểm chứng với người thật.
6. **Thiết kế**: mở 3 trang Draw.io KT-49, CL-49, TN-49. Phân biệt rõ mô-đun API theo hướng dịch vụ, lớp/Strategy và mô hình gợi ý với kết quả nghiên cứu.

## Chạy kiểm thử

`npm --prefix backend test`, `npm --prefix frontend run build` và `node research/evaluate.mjs research/results 20261227` không cần dữ liệu thật. CI hiện chạy hai build, unit test, thực nghiệm tổng hợp và test HTTP đã có. Workflow có cấu hình MySQL 8.4, chưa được chạy trên GitHub trong đợt này. Các test tích hợp như learning-journey-v49, performance-v49, security-v49 và collaborative-browser đòi hỏi DB riêng dùng một lần và môi trường TC_RUN_ISOLATED, không chạy trên DB đang dùng. Kết quả browser đã chạy bằng Chromium cloud; Windows Docker Desktop và MySQL 8.4 trên máy sinh viên chưa được xác nhận.

Không sử dụng down -v để sửa lỗi. Nếu cần bảo vệ môi trường public, dùng cấu hình public với HTTPS, khóa ổn định, mật khẩu mới và MFA admin; thanh toán thật, OAuth live, thiết bị/mạng người dùng thật chưa nằm trong kết quả kiểm tra lần này.
