# Vận hành TutorConnect v3.8 tinh gọn

## Chạy song song, không ảnh hưởng bản cũ

Giải nén vào một thư mục mới, mở PowerShell ở thư mục chứa launcher:

```powershell
powershell -ExecutionPolicy Bypass -File .\START-DEMO100.ps1 -ProjectName tutorconnect-demo100-gon -Port 8188
```

Mở http://localhost:8188. Chế độ này dùng hai volume (MySQL và tệp riêng) mới với tên dự án mới. Dữ liệu của bản cũ vẫn ở nguyên. Nếu chọn cổng khác, dùng đúng cổng đó khi mở web.

## Dùng lại dữ liệu đã có

1. Giữ thư mục bản cũ và sao lưu **cả MySQL lẫn kho tệp riêng** trước. Không chuyển sang tên dự án mới nếu mục đích là dùng lại dữ liệu.
2. Trước khi chuyển, dừng dự án bằng `stop`, không dùng `down -v`. Với Demo100, ở thư mục `TutorConnect` cũ chạy `docker compose --env-file .env.demo100 -p tutorconnect-demo100 -f compose.demo100.yaml stop`. Nếu đã dùng tên riêng, giữ đúng tên và tệp môi trường tương ứng. Với bản thường, dùng đúng project và Compose mà bạn đã chạy trước đây.
3. Giải nén gói tinh gọn vào thư mục mới. Với Demo100, **sao chép riêng** tệp `.env.demo100` từ thư mục `TutorConnect` cũ sang thư mục `TutorConnect` mới; nếu đã dùng tùy chọn `-ProjectName` thì dùng lại tên dự án, cổng và tệp `.env.demo100.<tên dự án>` cũ. Chạy launcher như trước. Không đổi bí mật hoặc xóa volume. Nếu đã sửa mã nguồn hoặc tùy biến Compose, đối chiếu và chuyển phần sửa của bạn trước.
4. Với bản thường, giữ `.env`, tên dự án, tên các volume và các thiết lập riêng của bản đang chạy. Chạy `run-windows.ps1` trong thư mục con `TutorConnect`. Cổng mặc định 8080. Nếu lúc trước chạy Compose với `-p`, chạy lại với cùng cờ `-p` và đúng tên cũ (launcher bản thường dùng tên khai báo trong Compose).
5. Kiểm tra đăng nhập, số lượng người dùng, một lịch học và một ảnh minh chứng đã lưu. Nếu không đúng, dừng bản mới và quay về thư mục cũ, không khởi tạo lại DB.

Hai tệp SQL khởi tạo không phải bản nâng cấp từ PHP hay từ DB cũ chưa đủ cột. Nếu đang ở bản cũ hơn v3.8 với schema khác, cần thử nâng cấp trên bản sao, không tự nhập `schema.sql` và `seed.sql`. Quy tắc quyền riêng tư và chứng từ trong app không thay thế quy trình tuân thủ khi dùng dữ liệu thật.

## Nhật ký và trạng thái

- `no configuration file provided`: đang ở sai thư mục. Ở thư mục ngoài chạy launcher, hoặc vào thư mục con `TutorConnect` để dùng Compose.
- Demo100 mặc định: trong thư mục con chạy `docker compose --env-file .env.demo100 -p tutorconnect-demo100 -f compose.demo100.yaml ps` hoặc thay `ps` bằng `logs --tail=80 web db`.
- MySQL lỗi 1045 sau khi chuyển nơi chạy: kiểm tra đúng cặp tệp môi trường và volume, không chia sẻ mật khẩu và không xóa volume. Nếu thấy launcher yêu cầu tệp môi trường cũ, dừng lại và dùng mục 2.

## Sao lưu và phục hồi có mã hóa

### Sao lưu trên Windows (bản thường)

Chuẩn bị Node 22+, Docker Compose, một vùng lưu tệp không công khai, khóa backup ngẫu nhiên 32 byte (base64) từ kho quản lý bí mật. Không dùng JWT secret hay khóa ảnh làm khóa backup; không commit khóa/backup. `TC_BACKUP_KEY` cần được cấp vào môi trường của tác vụ; không lưu trực tiếp giá trị vào lệnh đang chia sẻ.

1. Kiểm tra đúng tên project và bản đang chạy bằng `docker compose -f compose.yaml -p tutorconnect-v37 ps`.
2. Chọn khoảng bảo trì, dừng `web` nhưng để `db` chạy. Không dùng `down -v`. Nếu chạy nhiều API dùng cùng DB, dừng các tiến trình ghi độc lập trước.
3. Chạy `node .\scripts\backup.mjs create tutorconnect-v37 .\backups`. Công cụ đọc SQL và kho đối tượng riêng, mã hóa theo luồng, sau đó tự xác thực hai tệp. Cả hai tệp cùng một thư mục mới tạo mới là một bộ backup hoàn chỉnh.
4. Bật lại `web` bằng `docker compose -f compose.yaml -p tutorconnect-v37 up -d web`; kiểm tra `/api/health` và lịch.
5. Kiểm tra riêng: `node .\scripts\backup.mjs verify <tep.enc>`. Giữ khóa backup ngoài cùng chỗ với dữ liệu. Nếu dùng `PRIVATE_OBJECT_KEY` riêng, phải có kế hoạch lưu/phục hồi đúng khóa đó ngoài bộ tệp. Với khóa sinh tự động, khóa trong volume riêng đi theo bản backup đã mã hóa. Không nhập một khóa khác trên cùng dữ liệu ảnh.

Có thể lập Windows Task Scheduler gọi các bước 1–4 theo lịch trong một script riêng và ghi trạng thái thành công/thất bại. Không nên tự động đặt lịch trên máy chưa xác định thư mục, thời gian bảo trì và nơi lưu hợp lệ; mặc định đồ án không cài tác vụ hệ điều hành. Dùng `HTTP_LOG=true` để ghi JSON mức HTTP không có payload/địa chỉ email; chuyển stdout vào bộ thu log có phân quyền và thời hạn lưu phù hợp nếu vận hành thật.

### Sao lưu Demo100

Chuẩn bị `TC_BACKUP_KEY` như trên. Trong thư mục `TutorConnect`, dừng riêng web và giữ DB chạy:

```powershell
docker compose --env-file .env.demo100 -p tutorconnect-demo100 -f compose.demo100.yaml stop web
$env:TC_BACKUP_DEMO100 = '1'
node .\scripts\backup.mjs create tutorconnect-demo100 .\backups
Remove-Item Env:TC_BACKUP_DEMO100
```

Nếu dùng dự án riêng, thay tên dự án và tên tệp môi trường cho đúng. Sau khi có cả hai tệp mã hóa, dùng lại launcher với đúng tham số trước đó để bật web. Không đưa khóa sao lưu, tệp môi trường hoặc bản sao lưu lên Git.

### Diễn tập phục hồi
1. Tạo **dự án cách ly và cổng riêng**. Xác thực khóa và cả hai tệp. Mở vùng tạm trên ổ đĩa mã hóa có quyền truy cập riêng, bật `TC_RESTORE_STAGING=1`, rồi dùng `node scripts/backup.mjs unpack-staging <tep.enc> <tep-tam>`. Không giải mã vào Git/Downloads dùng chung.
2. Dừng app ở dự án phục hồi. Tạo schema trống ở DB **thử nghiệm**, nhập SQL từ tệp đã kiểm tra và khôi phục archive của kho đối tượng vào đúng volume riêng, giữ quyền chủ sở hữu của user app. Trên Windows PowerShell cũ đừng pipe dữ liệu nhị phân qua `Get-Content`; dùng Docker/Linux trong container hoặc công cụ sao chép và đọc tệp nhị phân.
3. Khởi động app bằng đúng khóa đối tượng. Kiểm tra phiên bản, số lượng tài khoản giả, 1 buổi học, 1 ảnh minh chứng hợp lệ, 1 ảnh đã bị xóa, và nhật ký audit. Đối chiếu mọi yêu cầu xóa được nhận sau ngày snapshot; không tái phát hành dữ liệu đã xóa. Nếu không qua, giữ bản hiện tại và sửa dự án phục hồi; không ghi đè volume gốc.
4. Hủy plaintext tạm theo quy trình của ổ mã hóa sau khi kiểm tra. Rà soát ai có quyền đọc backup và hạn lưu. Đồ án chưa có dịch vụ báo lỗi hoặc lịch sao lưu được cài sẵn.

Mã hóa/kiểm tra/giải mã đã được chạy với đầu vào kiểm thử giả lập. Điều đó không thay thế việc diễn tập đầy đủ với Docker Desktop/MySQL 8.4 trên máy triển khai.


## Web tự tắt với `EAI_AGAIN db`

Lỗi này cho biết ứng dụng không phân giải được tên dịch vụ `db` trong mạng Docker lúc kết nối. Bản v4.2 thử lại có giới hạn trong bước khởi động với lỗi kết nối tạm thời; cấu hình sai hoặc mật khẩu sai vẫn báo lỗi ngay. Không đặt DB_HOST thành `localhost` trong container web và không nạp lại CSDL để xử lý lỗi DNS.

Nếu vẫn bị lỗi, đọc `docker compose ps -a` và `docker compose logs --tail 60 web` từ đúng thư mục Compose. Có thể thử tạo lại riêng web (`docker compose up -d --no-deps --force-recreate web`) rồi kiểm tra `http://127.0.0.1:8080/api/health`. Nếu lỗi tái diễn, đối chiếu hai container có cùng mạng Compose và xác nhận đúng dự án trước khi thay đổi bất kỳ cấu hình Docker nào. Không dùng `docker compose down -v`.
