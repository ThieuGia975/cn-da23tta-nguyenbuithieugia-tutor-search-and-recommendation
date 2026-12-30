# TutorConnect v4.4: Lọc cộng tác theo gia sư

## Cách sử dụng

1. Đăng nhập cổng Học viên/Phụ huynh, vào **Gợi ý → Sở thích và hồ sơ tương tự**.
2. Bật **Dùng hồ sơ đã lưu và lịch sử xem để gợi ý hồ sơ tương tự**, bật **Bật lọc cộng tác** và chọn **Lưu sở thích**. Lọc cộng tác là tùy chọn riêng, mặc định tắt.
3. Lưu một gia sư bạn quan tâm, hoặc xem cùng một hồ sơ vào ít nhất hai ngày. Sau đó chạy gợi ý. Nếu có đủ bằng chứng, trang kết quả hiển thị **Có dùng lọc cộng tác**; các hồ sơ nhận tín hiệu có dòng lý do “Hồ sơ này và những gia sư bạn từng quan tâm thường được cùng quan tâm.”
4. Nếu chưa có hồ sơ neo hoặc chưa có đủ người học cùng tương tác, kết quả vẫn chạy theo cách cũ: chấm điểm theo tiêu chí khi có nhu cầu, hoặc gợi ý phổ biến khi chưa có nhu cầu cụ thể.

## Kịch bản trình diễn trên dữ liệu mẫu

Dùng bốn tài khoản học viên tổng hợp, không dùng tài khoản có dữ liệu cá nhân thật. Cả bốn tài khoản đăng nhập cùng một TutorConnect, qua các hồ sơ trình duyệt tách riêng hoặc lần lượt đăng xuất. Không cần mở thêm cổng. Với bộ dữ liệu tiêu chuẩn đi kèm, có thể dùng hai hồ sơ demo /tutors/1 và /tutors/11 (cùng có môn Toán); với bộ dữ liệu khác, chọn hai hồ sơ đã duyệt và ghi lại mã.

- Tài khoản kiểm tra bật hai tùy chọn trên, chỉ lưu hồ sơ A và chạy gợi ý môn mà cả A lẫn B cùng dạy. Chưa có đủ người học tham gia thì chưa có lý do cộng tác cho B.
- Ba học viên demo khác bật hai tùy chọn và lưu cả A và B **sau** khi lưu tùy chọn. Nếu đã lưu từ trước, có thể bỏ lưu rồi lưu lại trên tài khoản demo; nếu thao tác cùng giây, đợi một giây rồi thử lại. Tài khoản kiểm tra giữ nguyên chỉ lưu A.
- Chạy lại yêu cầu cũ. B có lý do cộng tác; B chỉ được đẩy lên nếu điểm cộng đủ so với chênh lệch xếp hạng ban đầu. Tắt chia sẻ ở một trong ba học viên rồi chạy lại; với nhóm mẫu đó, tín hiệu cộng tác biến mất.
- Đặt một điều kiện bắt buộc mà B không thỏa, ví dụ giới hạn học phí thấp hơn giá của B. B không được xuất hiện trong danh sách khớp, dù có đủ tương tác.
- Không dùng kịch bản dàn dựng này làm kết quả khảo sát hay chứng minh Hybrid có Precision@K, Recall@K hoặc NDCG@K cao hơn Content-Based.

## Thuật toán và quyền riêng tư

- Gia sư là một mục (item); tài khoản học viên là một dòng dữ liệu. Một người học đóng góp tối đa một tương tác nhị phân cho mỗi gia sư thông qua lượt lưu đang còn hiệu lực trong cửa sổ 90 ngày hoặc ít nhất hai ngày xem riêng trong cửa sổ 30 ngày. Chỉ dùng lượt lưu mới sau thời điểm bật và ngày xem sau ngày UTC đã bật. Các lượt xem cũ chưa đủ điều kiện không được khôi phục khi bật lại.
- Lọc hồ sơ đã duyệt và điều kiện bắt buộc trước. Tập gia sư neo xuất phát từ sở thích của tài khoản đang nhận gợi ý; người đó không được đếm trong nhóm hỗ trợ. Đếm số người học khác đã cùng tương tác với A và B. Một cặp phải có ít nhất 3 tài khoản khác đủ điều kiện. Tương đồng cosine nhị phân = số người tương tác cả hai chia căn bậc hai của tích lượt hỗ trợ A và B. Nhân thêm hệ số co điểm shared / (shared + 5), phối hợp theo trọng số của hồ sơ neo và giới hạn tối đa 8 điểm ưu tiên. Điểm phù hợp hiển thị vẫn giữ nguyên; điểm cộng chỉ ảnh hưởng thứ tự. Bậc ưu tiên chuyên môn IELTS và điều kiện bắt buộc vẫn được giữ.
- Chỉ dùng đóng góp của tài khoản học viên hoạt động đã bật riêng tính năng. Không lấy hồ sơ trẻ em, mô tả nhu cầu, tin nhắn hay điểm thanh toán để xây dựng ma trận. API không trả mã người hỗ trợ, cặp dữ liệu nội bộ hoặc số người hỗ trợ. Không lưu một bản sao ma trận chung; việc tắt hoặc xóa lượt xem có hiệu lực ở lần tính tiếp theo. Hủy lưu một hồ sơ bỏ tín hiệu từ lượt lưu đó (có thể vẫn còn tín hiệu từ nhiều ngày xem).
- Đề tài dùng lọc cộng tác dựa trên gia sư, không huấn luyện mô hình ngôn ngữ hay phân rã ma trận. Tham khảo: B. Sarwar, G. Karypis, J. Konstan và J. Riedl, “Item-based Collaborative Filtering Recommendation Algorithms,” WWW, 2001, https://doi.org/10.1145/371920.372071.
- Đây là mô-đun dành cho quy mô thử nghiệm. Truy vấn chỉ dùng các hồ sơ neo tối đa 20 và danh sách ứng viên tối đa 300 đang xét, không tính ma trận toàn danh mục trên mọi yêu cầu. Khi thiếu dữ liệu hoặc truy vấn không khả dụng, vẫn có kết quả dự phòng.

## Cập nhật từ v4.3

Sao lưu. Giải nén file mới nhưng không khởi động từ thư mục tạm. Chép đè backend/src và frontend/src vào đúng thư mục TutorConnect đang chạy. Giữ nguyên .env, compose.yaml, tên dự án và các volume; không import lại SQL. Trong thư mục có compose.yaml:

    docker compose up -d --build web

Backend tự tạo bảng recommendation_collaboration. Không ghi đè hồ sơ, lượt lưu, lịch hoặc thanh toán sẵn có; không tự bật tùy chọn cho tài khoản nào. Vào lại http://localhost:8080 và tải lại trang.

Kiểm thử: backend/test/collaborative.test.mjs (công thức và thứ tự); tests/collaborative-browser.mjs (API/UI, ngưỡng, xếp hạng, điều kiện bắt buộc, tắt chia sẻ, khử trùng ngày xem). Bài tích hợp chỉ chạy trên cơ sở dữ liệu mô phỏng dùng một lần.
