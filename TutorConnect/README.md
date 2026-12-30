# LearnBridge v4.9.2 · Quản lý bài tập, hoàn thiện giao diện và nghiên cứu

LearnBridge (tên cũ TutorConnect) hỗ trợ tìm kiếm, gợi ý và đặt lịch học gia sư. Bản v4.4 bổ sung lọc cộng tác theo gia sư và giữ kênh xác nhận học phí mô phỏng từ v4.3. Xem [cách bật và trình diễn](docs/LOC-CONG-TAC.md). Giao diện thống nhất theo Headspace, sử dụng ảnh stock giáo dục lưu cục bộ, hỗ trợ chế độ sáng và tối. Bổ sung thu hồi tin nhắn, tách cổng học viên/phụ huynh, gia sư, quản trị và hỗ trợ Google/Facebook khi cấu hình. Lịch học, tài khoản và thanh toán thử hiện có được giữ lại.

- Người dùng: http://localhost:8080/login → chọn học sinh/phụ huynh hoặc gia sư. Admin: http://127.0.0.1:8080/admin/login. Hai địa chỉ dùng chung hệ thống/port, phiên quản trị tách riêng.
- [Kết quả kiểm thử bảo mật v4.6](docs/KIEM-THU-BAO-MAT.md): 25 nhóm kiểm tra XSS, clickjacking và xác thực trên dữ liệu demo.
- Đăng nhập mạng xã hội dành cho học viên/phụ huynh và gia sư. Quản trị dùng email/mật khẩu và xác thực hai bước theo chế độ bảo mật. Xem [cấu hình Google và Facebook](docs/DANG-NHAP-XA-HOI.md).
- [Thu hồi tin nhắn](docs/THU-HOI-TIN-NHAN.md) áp dụng cho tin nhắn riêng, tin theo buổi học và nhóm học. Không xóa được bản sao người nhận đã lưu.
- Thẻ học phí giải thích vì sao chưa thể thanh toán. Mã nhận và số tiền vẫn là mô phỏng, không chuyển tiền thật.

## Bài tập và chấm bài v4.9.2

- Học sinh/phụ huynh nộp tệp hoặc câu trả lời trong nhật ký và mục Bài tập của tôi. Gia sư đính kèm đề và quản lý theo môn, người học, trạng thái; chấm, nhận xét, yêu cầu nộp lại.
- Thông báo dẫn tới đúng bài; tiến độ hiển thị điểm bài tập riêng với điểm buổi học. Tệp lưu kho mã hóa và chỉ thành viên buổi học tải được.
- [Hướng dẫn nghiệp vụ, API và giới hạn](docs/QUAN-LY-BAI-TAP-V492.md). Bảng homework_details tự tạo khi chạy server; giữ nguyên schema/seed gốc và dữ liệu đang có.

## Bản vá giao diện v4.9.1

- Biểu đồ tuần/tháng và điểm theo ngày: nhãn ngày/năm tách dòng, cột có chiều rộng tối thiểu, chỉ cuộn ngang trong khung biểu đồ.
- Trang đăng nhập/đăng ký: ảnh nằm sát nội dung giới thiệu, có khoảng đệm đều; form vẫn ưu tiên trên màn hình nhỏ.
- Thẻ gia sư có viền và vùng ảnh tách biệt, bố cục nhất quán sáng/tối. Không đổi nghiệp vụ, thuật toán hay dữ liệu.

## Nâng cấp chuyên ngành CNTT (v4.9)

- Tách **TutorCandidateRepository** và **RecommendationEngine**, áp dụng Strategy qua interface, sử dụng thành phần xếp hạng thuần cho thực nghiệm và kiểm thử; tối ưu ghép dữ liệu danh mục.
- Điều chỉnh mức ưu tiên lịch sử theo số hồ sơ làm mốc, bảo toàn điều kiện bắt buộc, ngưỡng cộng tác và quyền đồng ý. Trang Gợi ý có chế độ chỉ theo tiêu chí để đối chiếu và giải thích từng thành phần điểm.
- [Phòng thực nghiệm](research/README.md) chạy offline, xuất dữ liệu giả lập, Precision/Recall/NDCG@3/5/10, HitRate, Coverage, phân tổ warm/cold và chênh lệch paired bootstrap.
- [Hồ sơ nghiên cứu và kết quả v4.9](docs/NGHIEN-CUU-V49.md), [kiểm thử và kịch bản bảo vệ](docs/KIEM-THU-V49.md). Sơ đồ Draw.io cập nhật các mô-đun liên quan trong docs/v49-evidence.
- Không đổi schema/seed, port 8080, định danh kỹ thuật, dữ liệu đang lưu hay giao diện đã chốt. Không giả định dữ liệu mô phỏng là kết quả người dùng thật.

## Thương hiệu LearnBridge (v4.8)

Tên hiển thị, biểu tượng, tiêu đề trình duyệt, PWA, thông báo hệ thống và thư xác thực được cập nhật. Giữ nguyên thư mục kỹ thuật `TutorConnect`, dự án Compose `tutorconnect-v37`, tên CSDL, các volume, khóa bí mật và định danh phiên để tương thích với dữ liệu hiện có. Danh sách Google Tasks và thư mục Drive đã liên kết vẫn được dùng lại; tên mới áp dụng cho tài nguyên mới. Không đổi tên đề tài chính thức trong báo cáo.

## Tiến độ & kết quả học tập (v4.8)

Học sinh/phụ huynh chọn đúng người học và môn, xem tiến độ buổi học, bài tập, điểm, biểu đồ tuần/tháng và mục tiêu cá nhân; đánh dấu từng bài trong khóa học đã đăng ký, in hoặc lưu PDF theo bộ lọc. Gia sư ghi và sửa đánh giá của buổi đã hoàn thành do mình dạy. Điểm nhập thủ công, không tự chấm nội dung ngoài hệ thống. Các bảng mở rộng tự được tạo khi khởi động; không cần chạy lại seed. Xem [hướng dẫn và cách tính](docs/TIEN-DO-KET-QUA-HOC-TAP.md), [thương hiệu mới](docs/THUONG-HIEU-LEARNBRIDGE.md).

## Cài đặt tài khoản và bảo mật (v4.7)

Từ thanh điều hướng tài khoản chọn **Cài đặt tài khoản**. Trang này có thông tin cá nhân, đổi mật khẩu, MFA TOTP, mã khôi phục dùng một lần, thu hồi phiên cũ và nhật ký. Mặc định AUTH_MODE=local: không bắt buộc đổi mật khẩu hay bật 2FA. Chế độ public bắt buộc admin đã đổi mật khẩu và bật 2FA, cookie Secure, HTTPS và khóa bảo mật riêng. Xác minh/đổi email và khôi phục mật khẩu học viên/gia sư cần dịch vụ email được cấu hình. Xem [hướng dẫn cụ thể](docs/CAI-DAT-TAI-KHOAN-VA-2FA.md) và [nguồn ảnh](docs/NGUON-ANH.md).

## Học liệu ảnh và video (v4.5)

Gia sư tải tệp từ thiết bị, xem trước, gửi duyệt; học viên xem nội dung đúng quyền theo môn/lớp. Ảnh JPEG/PNG/WebP ≤ 5 MiB, video MP4/WebM ≤ 25 MiB. Liên kết video cũ vẫn dùng được. Xem [hướng dẫn và kiến trúc lưu trữ](docs/TAI-TEP-HOC-LIEU.md).

## Chạy trên Windows · cổng 8080

Đã có bản TutorConnect hoặc LearnBridge: cập nhật vào **thư mục TutorConnect đang chạy**, giữ nguyên `.env` và volume. Cập nhật mã nguồn, cả package.json/package-lock.json của backend, tài nguyên frontend và các biến môi trường mới trong Compose. Xem START-HERE.txt ở thư mục giải nén.

Mở Docker Desktop, mở PowerShell cạnh `compose.yaml` và chạy từng lệnh:

```powershell
Test-Path .\compose.yaml
```

Khi kết quả là `True`:

```powershell
docker compose up -d --build
```

Mở **http://localhost:8080**. Không chạy thêm một bản khác, không dùng `docker compose down -v` và không nạp lại `database/schema.sql và database/seed.sql` vào dữ liệu cũ. Nếu Windows vẫn hiển thị giao diện cũ sau khi build xong, tải lại trang bằng **Ctrl + F5**.

Chỉ khi cài mới mà chưa có cấu hình/dữ liệu, dùng `powershell -ExecutionPolicy Bypass -File .\run-windows.ps1` trong thư mục có `compose.yaml`. Tài khoản mẫu để chạy riêng trên máy: `lananh@giasu.local`, `triet@giasu.local`, `admin@giasu.local`, mật khẩu mẫu `password` khi DB mới. Tài khoản hiện có giữ mật khẩu cũ.

## Khóa học, nhóm học và thanh toán thử

Hướng dẫn hai vai và kiểm tra doanh thu: [Gia sư xác nhận học phí thử nghiệm](docs/GIA-SU-XAC-NHAN-HOC-PHI.md).

- Gia sư có thể mở khóa học có nhiều bài, gửi quản trị duyệt và tạo nhóm theo môn hoặc khóa học.
- Học sinh ghi danh để mở nội dung riêng, nhận lời mời nhóm, trao đổi trực tiếp và xem tài liệu/bài tập.
- Thanh toán chuyển khoản dùng mã mô phỏng và số tiền cố định. Không có tài khoản ngân hàng thật, không thu tiền thật.
- Xem [cách trình diễn và giới hạn](docs/KHOA-HOC-VA-NHOM-HOC.md).

## Phân quyền quản trị

Mở **Quản trị → Tài khoản & an toàn → Phân quyền quản trị** bằng tài khoản cấp cao. Có thể thêm, tìm, lọc, đổi quyền, tạm ngưng hoặc khôi phục quản trị viên chuyên trách. Các thay đổi cần lý do và xác nhận, được ghi vào nhật ký. Tài khoản cấp cao được bảo vệ; thay đổi quyền không xóa tài khoản, dữ liệu hoặc tài liệu. Quản trị viên chuyên trách cần đăng nhập lại sau khi quyền đổi.

## Thiết kế

- Theo [Headspace design.md được cung cấp](docs/DESIGN-HEADSPACE.md): xanh #0061ef, vàng #ffce00, hồng #ffa1cc, nền giấy ấm, chữ charcoal #2d2c2b, font Lato và fallback tiếng Việt. Minh họa SVG tự thiết kế, không dùng logo/tuyên bố của Headspace.
- Trang chủ có hai vùng tìm gia sư và trở thành gia sư, chọn mục tiêu, sân khấu tính năng, học liệu, nhận xét, FAQ, lời mời hành động. Các trang chức năng và dashboard giữ luồng nghiệp vụ, đồng nhất token; sáng/tối, thanh bên thu gọn và responsive.

## Cấu trúc

| Tệp / thư mục | Mục đích |
|---|---|
| `frontend/` | React, Vite, TypeScript, Tailwind; giao diện web |
| `backend/` | Node.js, Express, TypeScript; API, nghiệp vụ, JWT, Argon2id/bcrypt |
| `database/schema.sql` | Cấu trúc nền MySQL: bảng, cột, khóa chính/ngoại và ràng buộc |
| `database/seed.sql` | Dữ liệu khởi đầu, dữ liệu mẫu và dữ liệu biểu đồ của bản thường |
| `database/demo100.mjs` | Nạp thêm Demo100 với quan hệ giữa các bảng và tệp mẫu được mã hóa |
| `recommender/` | Python, FastAPI, scikit-learn tùy chọn; mặc định dùng bộ gợi ý TypeScript |
| `tests/`, `backend/test/` | Kiểm thử nghiệp vụ, API và trình duyệt |
| `docs/`, `API.md` | Vận hành, nghiệp vụ, tích hợp Google, hợp đồng API |
| `scripts/backup.mjs` | Sao lưu CSDL và kho tệp riêng có mã hóa |
| `compose.yaml`, `compose.demo100.yaml` | Hai cấu hình Docker tách riêng để không trộn dữ liệu |

Docker nạp `schema.sql` trước, `seed.sql` sau khi MySQL khởi tạo **volume mới**; các bảng và cột mở rộng vẫn do backend quản lý. Không nhập lại hai tệp SQL vào cơ sở dữ liệu đã có. Không gộp các bảng MySQL hoặc thay đổi quan hệ giữa chúng. `demo100.mjs` vẫn nạp giao dịch nguyên khối, không nạp trùng khi chạy lại và chỉ chạy với schema demo đúng tên. Bảng danh mục giữ số dòng hợp lý; không phải mọi bảng đều có đúng 100 bản ghi.

- [Kịch bản demo, nghiệp vụ và kiểm thử](docs/NGHIEP-VU.md)
- [Cập nhật, lỗi thường gặp, sao lưu/phục hồi](docs/VAN-HANH.md)
- [Google Workspace (tùy chọn)](docs/GOOGLE-TICH-HOP.md)
- [Hợp đồng API](API.md)

Không đưa bản demo cùng các tài khoản mẫu lên mạng công khai. Thanh toán mặc định là mô phỏng. Các ảnh chụp cũ và tài liệu theo từng bản phát hành vẫn có trong ZIP v3.8 trước.

### Báo cáo vi phạm và khóa tài khoản (v3.9.3)
Người dùng có thể báo cáo hồ sơ gia sư, đối tác trong buổi học hoặc một tin nhắn cụ thể. Quản trị viên có quyền An toàn xác minh trước khi cảnh cáo/khóa. Mời xem [cách cập nhật và trình diễn](docs/BAO-CAO-VI-PHAM.md).
