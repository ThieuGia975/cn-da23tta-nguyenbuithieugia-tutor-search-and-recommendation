# Thu hồi tin nhắn

- **Trò chuyện riêng và theo buổi học:** mở mục Tin nhắn, chọn cuộc trò chuyện, bấm **Thu hồi tin nhắn** hoặc **Thu hồi ảnh** ở nội dung do mình gửi rồi xác nhận.
- **Nhóm học:** thành viên có thể thu hồi tin nhắn của chính mình. Tài liệu và bài tập không thuộc chức năng thu hồi tin nhắn.
- Người tham gia thấy dòng “Tin nhắn đã được thu hồi” hoặc “Ảnh đã được thu hồi”, không thấy nội dung gốc trong lịch sử hay bản xem trước. Ảnh đã thu hồi không còn tải được qua TutorConnect. Không thể xóa ảnh, ảnh chụp màn hình hay văn bản mà người nhận đã lưu trước đó.
- Thu hồi đẩy tín hiệu cập nhật qua kênh trực tiếp hiện có; tải lại trang vẫn giữ kết quả. Việc bấm xác nhận lần nữa không tạo thêm tin nhắn hoặc thông báo.
- Chỉ bộ phận có quyền xem báo cáo mới thấy bằng chứng văn bản của một tin đã bị báo cáo **trước khi** thu hồi. Chức năng này không cho quản trị viên đọc thêm cuộc trò chuyện. Tin không có báo cáo được xóa phần nội dung gốc sau khi thu hồi.
- Khi chạy bản mới, các cột thời điểm thu hồi được thêm nếu còn thiếu. Không nạp lại `database/schema.sql và database/seed.sql` vào cơ sở dữ liệu đang có. Sau khi sử dụng thu hồi, không chạy lại mã cũ không biết trạng thái này, vì mã đó không bảo đảm ẩn nội dung gắn với báo cáo.

## Kiểm thử

`tests/message-recall-browser.mjs` kiểm tra bằng dữ liệu mẫu cục bộ: quyền người gửi, cập nhật trực tiếp, tải lại, không đọc được nội dung và ảnh qua API, mục nhóm không phải tin nhắn, và giữ đúng bằng chứng của báo cáo cũ. Không chạy trên tài khoản/dữ liệu thật.
