# Chuyển khoản mô phỏng cho buổi học

Bản đồ án **không thu tiền thật**, không kết nối ngân hàng và không phát hành tài khoản ảo ngân hàng. Mã bắt đầu bằng `TCDEMO-` chỉ có ý nghĩa trong môi trường demo; không dùng làm số tài khoản hay nội dung khi chuyển tiền thật. Giữ `PAYMENT_MODE=demo` để trình diễn.

1. Học sinh vào **Thanh toán → Buổi học có thể thanh toán → Mở thanh toán** (hoặc mở thẻ Thanh toán học phí trong yêu cầu học đã xác nhận).
2. Chọn **Tạo mã chuyển khoản mô phỏng**. Phiếu hiển thị mã nhận, nội dung mã riêng và số tiền VND đã chốt theo báo giá của buổi học. Chỉ người học của buổi mới tạo phiếu và xem mã tài khoản mô phỏng.
3. Nhập số tiền vào form **Đối chiếu chuyển khoản thử** rồi xác nhận. Thử nhập lệch số tiền để thấy giao dịch vẫn chờ, sau đó nhập đúng. Mã tài khoản, nội dung và số tiền đều phải khớp.
4. Có thể **Hủy phiếu** khi chưa thành công rồi chọn **Tạo thanh toán mô phỏng** như trước, hoặc tạo phiếu mới. Không tạo song song hai giao dịch hoạt động cho một buổi. Gửi lại kết quả không thu thêm hay báo thành công thêm lần nữa.
5. Vào Thanh toán để xem trạng thái và kênh giao dịch. Thanh toán khóa học có lịch sử riêng ở **Khóa học của tôi**. Bản này không tự hoàn tiền.

Khi cài `PAYMENT_MODE=vnpay-sandbox` với cấu hình hợp lệ, giữ nguyên luồng VNPAY Sandbox cho buổi học. Không mạo nhận đã tích hợp tài khoản ngân hàng hoặc đã kiểm thử với ngân hàng thật.

## API buổi học

- `POST /api/bookings/:id/payment`, thân `{"method":"transfer-demo"}`: tạo hoặc trả về giao dịch đang tồn tại. Thân `{}` giữ luồng thông thường.
- `POST /api/bookings/:id/payment/transfer-demo`: `{"result":"paid","reference":"…","accountCode":"TCDEMO-…","amount":123000}` chỉ dùng để thử đối chiếu; hoặc `{"result":"cancelled","reference":"…"}` để hủy phiếu đang chờ.
- `GET /api/bookings/:id/payment` và `GET /api/payments` có thêm trường `method`. Phiếu của người học có trường `transfer` chứa mã, nội dung và số tiền. Tất cả các trạng thái vẫn thuộc sổ giao dịch mô phỏng hiện có, không đổi cấu trúc cơ sở dữ liệu.
