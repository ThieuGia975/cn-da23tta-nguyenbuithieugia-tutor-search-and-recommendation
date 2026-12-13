# Thanh toán TutorConnect: mô phỏng và VNPAY Sandbox

**Không thu tiền thật.** TutorConnect không có chế độ VNPAY Live, không tự gửi
lệnh thu tiền hoặc hoàn tiền, không yêu cầu thông tin tài khoản ngân hàng/thẻ và
không lưu các thông tin đó. Hai chế độ dưới đây đều chỉ phục vụ đồ án.

## 1. Chạy mô phỏng ngay trên máy

Mặc định `PAYMENT_MODE=demo`; không cần tài khoản hay kết nối VNPAY.

1. Học viên đăng nhập, tạo **lịch có ngày/giờ** với một gia sư đã công bố học phí.
2. Gia sư nhận lịch. Học viên mở thanh toán từ lịch đã nhận. Giá được lấy từ
   hồ sơ gia sư, đơn vị VND, quy ước một buổi đặt lịch là một giờ.
3. Chọn bắt đầu để nhận mã giao dịch. Máy chủ ghi lại giá hiện tại của gia sư
   khi tạo giao dịch, không lấy số tiền từ biểu mẫu và không đổi giá của giao
   dịch đã tạo khi gia sư chỉnh hồ sơ.
4. Chọn **mô phỏng thất bại** để kiểm thử việc tạo lại giao dịch, hoặc **mô phỏng
   thành công** để kiểm tra kết quả. Lần thử mới sau thất bại có mã mới và lấy
   báo giá lại từ hồ sơ hiện tại. Tải lại hoặc bấm bắt đầu nhiều lần khi còn
   giao dịch chờ không tạo thêm giao dịch.
5. Người học và gia sư xem được kết quả giao dịch thuộc về lịch của mình.
   Quản trị viên xem được lịch sử, nhưng không được lập hay xác nhận giao dịch
   thay học viên. Không thể chuyển giao dịch đã thanh toán thành chưa thanh toán.
6. Thông báo trong ứng dụng: học viên nhận kết quả thành công/thất bại/hủy tại
   cổng; gia sư nhận thông báo thành công. Gửi lại kết quả không sinh thông báo
   trùng. Không dùng email hoặc SMS.

Hủy/đổi lịch không tự hủy hay hoàn tiền cho một giao dịch đã xác nhận. Giữ riêng
hai trạng thái lịch học và thanh toán để phục vụ đối soát. Lịch cũ nhập từ PHP
chưa có ngày/giờ không phát sinh thanh toán.

## 2. Bật VNPAY Sandbox nếu cần trình diễn tích hợp

Dùng mã web và secret **do môi trường VNPAY Sandbox cấp**, không dùng thông tin
VNPAY Live. Đặt các biến trong tệp `.env` cục bộ hoặc trang biến môi trường máy
chủ; không đưa bí mật lên Git:

```dotenv
PAYMENT_MODE=vnpay-sandbox
VNPAY_TMN_CODE=<mã sandbox tám ký tự>
VNPAY_HASH_SECRET=<secret được cấp cho sandbox>
VNPAY_RETURN_URL=https://<tên-miền-thử-nghiệm>/api/payments/vnpay/return
```

1. Đảm bảo URL trả về nằm trên chính miền HTTPS của TutorConnect. Khai báo URL
   IPN công khai bằng **HTTPS** với VNPAY Sandbox:
   `https://<tên-miền-thử-nghiệm>/api/payments/vnpay/ipn`. Chỉ chuyển hướng
   trình duyệt về ứng dụng không đủ; VNPAY phải gọi được IPN từ máy chủ của họ.
   Dùng chế độ mô phỏng nếu chỉ chạy localhost.
2. Học viên khởi tạo giao dịch và được chuyển tới đúng miền
   `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`. Dùng dữ liệu thử nghiệm
   từ tài liệu VNPAY, không nhập thông tin thanh toán thật.
3. Khi người dùng quay về, ứng dụng kiểm tra chữ ký và mã giao dịch nếu có rồi
   chuyển về trang lịch học để xem kết quả. Đường dẫn trình duyệt **không cập nhật
   thanh toán**. Chỉ callback IPN hợp lệ mới cập nhật.
4. Trạng thái chưa rõ từ VNPAY không được coi là thất bại cuối cùng. Liên kết
   hết hạn sau 15 phút; nếu giao dịch còn chờ IPN thì hệ thống không phát hành
   mã mới tự động. Kiểm tra cấu hình IPN/đối soát trên sandbox; không xóa hàng
   giao dịch để tạo lại. Chỉ khi VNPAY báo thất bại sau xác thực mới cho thử lại.
   Không đổi mã cửa hàng/chế độ giữa chừng khi còn giao dịch sandbox chờ xử lý.
5. Trở về `PAYMENT_MODE=demo` để demo không cần mạng hoặc thông tin sandbox.

Tham khảo: [Tài liệu PAY 2.1.0 của VNPAY](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html)
và [bảng mã phản hồi](https://sandbox.vnpayment.vn/apis/docs/bang-ma-loi/).

## 3. Kỹ thuật, dữ liệu và kiểm thử

- Bảng mới `booking_payments` được tạo khi API khởi động nếu chưa tồn tại. Không
  sửa các yêu cầu học cũ; mỗi lần thử có mã duy nhất, giá chốt và thời gian bắt đầu.
  Một lịch tối đa có một giao dịch đang chờ hoặc đã thanh toán; mỗi mã giao dịch
  thành công của VNPAY cũng chỉ gắn với một giao dịch nội bộ.
- Tạo giao dịch và tiếp nhận callback lấy khóa trên lịch trước khi đổi trạng
  thái; kết quả và thông báo được ghi trong cùng giao dịch MySQL. Kiểm tra
  HMAC-SHA512, TMN code, mã tham chiếu, tiền đã chốt và trạng thái trước khi
  xử lý. VNPAY nhận số tiền VND nhân 100; mã phản hồi và mã trạng thái đều phải
  là `00` thì mới ghi thành công.
- Nếu VNPAY báo thành công hợp lệ sau khi lịch học bị hủy, lịch vẫn hủy và dữ
  liệu thanh toán sandbox vẫn ghi đúng kết quả đã nhận; không tự hoàn tiền.
- Chạy unit test trong `backend` bằng `npm test`. Không cần VNPAY để kiểm tra
  chữ ký, định dạng số tiền, ngày giờ, trường lặp, và phân loại callback.
  Để kiểm tra kết nối thực với VNPAY Sandbox phải có cấu hình thử nghiệm hợp lệ
  và IPN HTTPS truy cập được. Không có bài kiểm thử nào thu tiền thật.

| API | Hành vi |
|---|---|
| `GET /api/bookings/:id/payment` | Trạng thái, giá, chế độ, mã nếu có, khả năng thanh toán của người gọi |
| `POST /api/bookings/:id/payment` | Khởi tạo hoặc lấy lại giao dịch đang chờ/đã thanh toán |
| `POST /api/bookings/:id/payment/demo` | Nhận `{result, reference}`; chỉ xử lý đúng lượt mô phỏng của học viên |
| `GET /api/payments` | Tối đa 150 giao dịch gần nhất, một giao dịch mới nhất cho mỗi lịch người dùng được xem |
| `GET /api/payments/vnpay/ipn` | Callback máy chủ, trả `RspCode`; xác thực trước khi thay đổi trạng thái |
| `GET /api/payments/vnpay/return` | Kiểm tra phản hồi rồi chuyển hướng về lịch học; không đổi trạng thái |
