# Thiết kế hướng đối tượng và kịch bản bảo vệ

## Phân lớp
React tạo yêu cầu JSON → Express kiểm tra cookie, quyền và cấu trúc dữ liệu → các mô-đun nghiệp vụ (lịch, gợi ý, hồ sơ) → MySQL. FastAPI tùy chọn chỉ nhận tiêu chí và hồ sơ dạy được phép công khai, không nhận mật khẩu, token, email, tin nhắn hoặc thông tin liên hệ.

| Thành phần | Trách nhiệm | Điểm cần trình bày |
|---|---|---|
| `BookingRequest` trong `backend/src/domain.ts` | Giữ trạng thái, kiểm soát thao tác và giờ kết thúc | Đóng gói: lớp quản lý trạng thái, không gán trực tiếp từ form. Kiểm thử lớp riêng, không cần DB. |
| `RecommendationStrategy` | Hợp đồng `rank(criteria, tutors)` | Trừu tượng. Hai lớp khác nhau có cùng giao diện; không phải sửa màn hình khi đổi cách xếp hạng. |
| `PopularStrategy` và `ContentStrategy` | Tính điểm phổ biến / dựa trên nhu cầu | Đa hình. Điểm đi cùng lý do giải thích. |
| `bookings.ts` | Giao dịch, tránh trùng lịch, tin nhắn, đánh giá | Kết hợp quy tắc lớp nghiệp vụ với kiểm tra quyền sở hữu và ràng buộc DB. |
| `auth.ts` + `server.ts` | Xác thực, phân quyền, phát cookie và xử lý lỗi | Phân quyền cả ở API; không dựa vào việc ẩn nút ở frontend. |

Các quan hệ chính: một người dùng có một hồ sơ học sinh **hoặc** hồ sơ gia sư; gia sư có nhiều môn/cấp/lịch rảnh; một yêu cầu liên kết học sinh, gia sư và môn; mỗi yêu cầu có nhiều tin nhắn, tối đa một đánh giá. Một người dùng có nhiều thông báo; thông báo có thể trỏ về yêu cầu.

## Cách trình bày thuật toán
Cho giảng viên thấy ba trường hợp theo thứ tự:
1. Khách chưa nhập tiêu chí: hệ thống dùng dữ liệu lượt xem và đánh giá để gợi ý phổ biến.
2. Học sinh đặt Toán lớp 12, online, 200.000 đồng và chọn một số buổi. Hệ thống lọc môn/hình thức, chuẩn hóa điểm theo tiêu chí đã nhập, trả thứ tự và lý do, ví dụ “Trong ngân sách”, “Trùng 2 buổi rảnh/tuần”.
3. Gõ “Toán lớp 12 online dưới 200k” trong trợ lý, rồi gõ tiếp “ở Trà Vinh”. Tiêu chí trước còn trong cuộc hội thoại, hệ thống bổ sung khu vực. Không khẳng định có mô hình AI tạo sinh.

Điểm TypeScript:
```text
Score = 100 × tổng(trọng số × độ phù hợp) / tổng trọng số đã tham gia
Môn 30 • Lớp 15 • Khu vực 12 • Học phí 10 • Lịch 10
Mục tiêu 10 • Đánh giá 10 • Hình thức 8 • Kinh nghiệm 5
```
Lý do hiển thị khi có phần tiêu chí khớp. Chất lượng (đánh giá và kinh nghiệm) được dùng trong chấm theo hồ sơ. Dịch vụ Python tùy chọn có công thức riêng trong `recommender/README.md`; mỗi nhánh ghi `strategy` ở kết quả để đối chiếu.

## Kịch bản kiểm thử chấp nhận
| Kịch bản | Thao tác | Kết quả mong đợi |
|---|---|---|
| Tìm kiếm | Chọn môn/cấp/học phí; đặt ngân sách cực thấp | Danh sách đúng bộ lọc hoặc trạng thái rỗng, không lỗi. |
| Gợi ý | Gửi tiêu chí/toàn bộ trống; bật/tắt Python | Có điểm, lý do, nhãn chiến lược; TypeScript vẫn chạy nếu Python không sẵn sàng. |
| Giữ giờ | Học sinh chọn giờ tương lai; tài khoản khác gửi vào giờ đã giữ | Một yêu cầu thành công, yêu cầu trùng HTTP 409. Hủy sẽ mở lại giờ. |
| Chuyển trạng thái | Học sinh thử nhận, gia sư nhận đúng yêu cầu, thử hoàn thành sớm | Học sinh không được nhận; gia sư nhận được; không hoàn thành trước giờ kết thúc. |
| Trò chuyện | Hai bên gửi/đọc; học sinh thứ ba thử mở cùng ID | Chỉ hai người tham gia thấy và gửi được; người khác nhận 404. |
| Thông báo | Gửi yêu cầu, gia sư nhận, gửi tin; đánh dấu đã đọc | Hai bên có thông báo đúng sự kiện, có thể quay về yêu cầu. |
| Đánh giá | Đánh giá yêu cầu chờ, sau đó yêu cầu hoàn thành; thử gửi lần hai | Yêu cầu chờ bị từ chối; hoàn thành được đánh giá 1 lần. Quản trị có thể ẩn, điểm gia sư tính lại. |
| Duyệt hồ sơ | Gia sư mới đăng ký; quản trị duyệt; khách tìm | Chỉ hồ sơ đã duyệt và tài khoản hoạt động xuất hiện. |
| MVP responsive | Mở các trang công khai và vùng từng vai trò trên máy tính/điện thoại | Nội dung phù hợp chiều rộng, có điều hướng và phản hồi tải/lỗi. |

Bài kiểm thử tự động: `backend/test/domain.test.mjs`, `recommender/tests/` và `tests/smoke.py`.
