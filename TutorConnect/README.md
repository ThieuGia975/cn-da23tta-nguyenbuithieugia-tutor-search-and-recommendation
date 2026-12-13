# TutorConnect v2.2
**Hệ thống web hỗ trợ tìm kiếm, gợi ý và đặt lịch gia sư.** Đây là bản chuyển mã nguồn từ PHP sang TypeScript; PHP không còn là môi trường chạy. Giao diện React dựng lại bố cục đã duyệt: trang chủ xanh dương–cam, tìm kiếm/gợi ý xanh lục, hồ sơ gia sư tông tím, khu học sinh, khu gia sư và quản trị có thanh điều hướng riêng. Các khu vực tự điều chỉnh trên trình duyệt điện thoại, không phải ứng dụng cài từ app store.

**Nâng cấp từ v2 hoặc v2.1?** Đọc [hướng dẫn cập nhật v2.2 và giữ database](docs/NANG-CAP-V2.2.md). Bản này không yêu cầu khởi tạo lại dữ liệu. [Tính năng v2.1](docs/NANG-CAP-V2.1.md) vẫn còn.

## 1. Chạy trên Windows
1. Giải nén ZIP. Mở **Docker Desktop**, đợi Docker Engine chạy.
2. Mở thư mục `TutorConnect` trong File Explorer, nơi có `compose.yaml`. Gõ `powershell` vào thanh địa chỉ và nhấn Enter.
3. Chạy:
   ```powershell
   Test-Path .\compose.yaml
   powershell -ExecutionPolicy Bypass -File .\run-windows.ps1
   ```
   Lệnh đầu phải trả `True`. Trình chạy tạo `.env` với mật khẩu và JWT secret mới nếu chưa có, rồi build và khởi động. Không sửa cài đặt PowerShell vĩnh viễn.
4. Mở **http://localhost:8080**. Xem trạng thái bằng `docker compose ps`. Kiểm tra API bằng `Invoke-RestMethod http://localhost:8080/api/health`.

**Chạy thủ công:** `Copy-Item .env.example .env`; sửa các bí mật trong `.env`; chạy `docker compose config --quiet` sau đó `docker compose up --build -d`. Không commit `.env`. Nếu cổng 8080 đang bị bản PHP dùng, đổi `WEB_PORT=8081` trong `.env`, rồi mở `http://localhost:8081`.

**Thêm dịch vụ Python (tùy chọn):** `powershell -ExecutionPolicy Bypass -File .\run-windows.ps1 -Python`. Khởi động không có cờ này sẽ dùng dịch vụ TypeScript. Python không được công khai ra Internet và không có tài khoản kết nối MySQL. Nếu Python ngừng hoạt động, Express vẫn trả kết quả TypeScript. Có thể xem trạng thái qua `docker compose --profile python ps`.

| Vai trò demo | Email | Mật khẩu |
|---|---|---|
| Học sinh | `lananh@giasu.local` | `password` |
| Gia sư | `triet@giasu.local` | `password` |
| Quản trị | `admin@giasu.local` | `password` |

Tài khoản trên là **dữ liệu demo**, không dùng cho môi trường công khai. Lần đăng nhập đầu, mật khẩu mẫu tương thích bcrypt từ bản PHP được băm lại bằng Argon2id. Tài khoản tạo mới dùng Argon2id ngay.

## 2. Chức năng theo vai trò
| Người dùng | Chức năng |
|---|---|
| Khách | Tìm kiếm theo tên/môn; lọc theo cấp, khu vực, giờ học trực tuyến/trực tiếp, kinh nghiệm, đánh giá và học phí; sắp xếp và phân trang; xem hồ sơ công khai, đánh giá, lịch rảnh; dùng trợ lý tìm gia sư không cần API key. |
| Học sinh / phụ huynh dùng tài khoản học sinh | Cập nhật mục tiêu, môn/lớp, thời gian rảnh, khu vực, ngân sách; tải ảnh đại diện; nhận gợi ý có điểm và lý do; lưu gia sư; đặt lịch ngày/giờ; xem lịch; nhắn tin theo yêu cầu; đọc thông báo; hủy trước giờ học và đánh giá sau khi hoàn thành. |
| Gia sư | Đăng ký, sửa hồ sơ chuyên môn, ảnh, học phí, môn, cấp và lịch rảnh hằng tuần; theo dõi duyệt; nhận/từ chối yêu cầu, xác nhận hoàn thành; xem lịch, trao đổi và nhận thông báo. |
| Quản trị | Thống kê yêu cầu theo tháng, duyệt hồ sơ, quản lý trạng thái tài khoản, danh mục môn/lớp, xem yêu cầu và ẩn/hiện đánh giá. Không truy cập nội dung tin nhắn của học sinh/gia sư từ trang quản trị. |

**Phần bổ sung lớn so với bản PHP:** lịch có ngày/giờ cụ thể, giữ khung giờ để tránh trùng, lịch tháng theo ngày đã đặt, hộp thư theo từng yêu cầu, chuông thông báo, trợ lý dạng hội thoại theo tiêu chí, mục tiêu học trong hồ sơ và dịch vụ gợi ý Python tùy chọn. Bản v2.2 bổ sung lịch cá nhân, chuông thông báo và thanh toán học phí thử nghiệm. Hệ thống không thu tiền thật, không tích hợp video call, email/SMS hoặc mô hình ngôn ngữ bên ngoài. Trợ lý đọc tiêu chí từ câu tiếng Việt, không phải AI tạo sinh; gợi ý Python dùng so khớp hồ sơ và TF-IDF, không giả lập đánh giá hay điểm số.

## 3. Quy tắc đặt lịch và bảo mật
- Gia sư công bố buổi rảnh theo tuần. Mỗi giờ bắt đầu biểu diễn một buổi 60 phút (giờ Việt Nam). Học sinh chỉ đặt trong các giờ còn trống, trong 90 ngày tới. Giờ trống không phải lịch dạy đã xác nhận.
- `pending → accepted → completed`; gia sư có thể từ chối khi chờ. Học sinh hoặc gia sư có thể hủy khi đang chờ/đã nhận, trước giờ bắt đầu. Chỉ gia sư xác nhận hoàn thành sau giờ kết thúc. Yêu cầu cũ chưa có ngày được giữ nguyên và hiển thị chưa có giờ.
- Yêu cầu chờ/đã nhận giữ chỗ của gia sư và học sinh. Giao dịch MySQL khóa bản ghi theo gia sư và học sinh trước khi kiểm tra, ngăn hai yêu cầu cùng giờ kể cả khi gửi đồng thời. Hủy/từ chối giải phóng giờ. Buổi đã hoàn thành chỉ nhận một đánh giá từ chính học sinh.
- JWT 2 giờ dùng cookie HttpOnly, SameSite=Lax; không lưu token trong localStorage. Cookie Secure khi chạy HTTPS. API kiểm tra vai trò và quyền sở hữu lúc truy cập. Mật khẩu băm Argon2id, không lưu dạng rõ. MySQL không mở cổng ra máy chủ theo Compose mặc định.
- JPEG/PNG/WebP tối đa 512 KiB. Ảnh gia sư đã duyệt có thể xem công khai; ảnh tài khoản riêng chỉ chủ tài khoản xem được. Tin nhắn chỉ hai người của yêu cầu có quyền đọc/ghi.

## 4. Thuật toán gợi ý và phần OOP
- Không có tiêu chí: xếp hạng phổ biến dựa trên lượt xem và đánh giá có hiệu chỉnh theo số lượng đánh giá.
- Có tiêu chí hoặc hồ sơ học sinh: lọc môn/hình thức đã chọn, sau đó tính tổng có trọng số cho môn, cấp, khu vực, học phí, lịch rảnh, mục tiêu, đánh giá và kinh nghiệm. Chỉ tính trọng số của các tiêu chí được cung cấp, cộng điểm chất lượng. Ngân sách là tiêu chí xếp hạng; dùng bộ lọc học phí tối đa nếu cần giới hạn cứng.
- Lịch rảnh dùng các cặp ngày–buổi. Văn bản mục tiêu dùng từ khóa (TypeScript), hoặc TF-IDF/cosine (Python). Gợi ý trả điểm và lý do từ dữ liệu thực. Có thể sử dụng môn gia sư từng lưu/xem làm tín hiệu khi thiếu môn trong hồ sơ.
- Hai chiến lược TypeScript và ranh giới dịch vụ Python được mô tả chi tiết trong [tài liệu thiết kế](docs/THIET-KE-VA-KIEM-THU.md). Xem [hợp đồng API](API.md).

## 5. Cấu trúc thư mục
```text
TutorConnect/
  frontend/           React, Vite, TypeScript, Tailwind CSS
  backend/src/        Express, mô hình OOP, xác thực và truy cập MySQL
  backend/test/       Kiểm thử lớp nghiệp vụ TypeScript
  recommender/        FastAPI, scikit-learn, kiểm thử Python
  database/           Schema, nâng cấp schema và dữ liệu demo
  tests/smoke.py      Kiểm thử API trên bản demo sạch
  docs/               Kiến trúc, kiểm thử và hướng dẫn nâng cấp
  Dockerfile          Build giao diện và API vào cùng image
  compose.yaml        Chạy web + MySQL + Python tùy chọn
  run-windows.ps1     Khởi động nhanh bằng PowerShell
  render.yaml        Cấu hình tham khảo để deploy web trên Render
```

## 6. Phát triển và lỗi thường gặp
- `docker compose logs -f web db` xem lỗi khởi động. `docker compose stop` dừng mà không xóa dữ liệu. **Không chạy `docker compose down -v`** nếu còn dữ liệu cần giữ.
- Chạy test TypeScript: vào `backend`, `npm ci`, `npm test`. Build giao diện: vào `frontend`, `npm ci`, `npm run build`. Yêu cầu Node.js 22 trở lên. Vite ở chế độ dev chuyển `/api` về localhost:3000; có thể chạy từng phần khi đã cấu hình MySQL và JWT.
- `python tests/smoke.py` sau khi web chạy với bộ seed demo. Bài test tạo tài khoản, yêu cầu và thông báo thử; chỉ chạy với DB demo. `TC_URL` đổi URL (mặc định localhost:8080). CI hay chạy trên port khác chỉ cần đặt biến này.
- Muốn đưa lên Internet, dùng bản build cùng một tên miền (Render chẳng hạn) và MySQL có lưu trữ lâu dài. Không dùng seed có tài khoản mẫu cho web công khai. Xem thêm [triển khai và chuyển dữ liệu](docs/TRIEN-KHAI-VA-CHUYEN-DU-LIEU.md). Chưa có website cloud được xuất bản từ ZIP này.
