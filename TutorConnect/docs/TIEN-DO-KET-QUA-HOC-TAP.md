# Tiến độ & kết quả học tập

## Học sinh/phụ huynh

Mở **Tổng quan → Lớp học của tôi → Xem tiến độ & kết quả học tập** hoặc mục **Tiến độ & kết quả** trên thanh điều hướng.

- Chọn tài khoản chính hoặc một hồ sơ con còn đồng ý học tập; chọn môn và khoảng ngày. Không trộn hồ sơ con với tài khoản chính.
- Báo cáo mặc định 90 ngày đến ngày hiện tại theo giờ Việt Nam; tối đa 366 ngày, tính theo ngày học.
- Theo dõi số buổi hoàn thành, số nhật ký, bài tập hoàn thành và điểm trung bình, biểu đồ tuần/tháng, diễn biến điểm trung bình theo ngày và bảng dữ liệu.
- Xem từng buổi và mở nhật ký tương ứng. Điểm đánh giá, nhận xét và mức độ tiếp thu/tham gia do gia sư của chính buổi học ghi.
- Mục tiêu cá nhân: tạo tên mục tiêu, môn (hoặc mục tiêu chung), đơn vị, chỉ tiêu, số đã thực hiện và hạn. Cập nhật số đã thực hiện thực tế; mục tiêu được đánh dấu đạt khi hai giá trị bằng nhau. Chỉ người quản lý tài khoản/hồ sơ xem và cập nhật. Không dùng giá trị mục tiêu để tính điểm tự động.
- Khóa học: khi đã đăng ký thành công, mở một bài trong giáo trình rồi bật/tắt “Đã hoàn thành bài học”. Tiến độ bám vào mã bài học và tài khoản đã đăng ký. Báo cáo hiển thị tỷ lệ số bài tự đánh dấu trên tổng số bài khóa học, không phải chứng nhận năng lực.
- Nút **In báo cáo / lưu PDF** mở hộp thoại in của trình duyệt; chọn Lưu dưới dạng PDF. Bản in chỉ có hồ sơ, môn và kỳ báo cáo đang xem, không có khung chat, điều hướng hoặc nút thao tác. Bảng dữ liệu thay cho biểu đồ ở bản in. Kiểm tra tệp và bảo quản ở nơi an toàn.

## Gia sư

Mở **Tiến độ & kết quả**, chọn người học có buổi học đã xác nhận hoặc hoàn thành với mình. Nếu là hồ sơ trẻ, hiển thị tên tài khoản của người đại diện và mã hồ sơ, không công khai tên gợi nhớ của trẻ.

Tại từng buổi đã hoàn thành: **Ghi đánh giá** / **Sửa đánh giá**.

- Tên bài đánh giá và điểm từ 0 đến 10 (có thể để trống nếu không chấm điểm).
- Mức độ tiếp thu / tham gia từ 1 đến 5 hoặc chưa đánh giá.
- Chuyên cần: đúng giờ, đi trễ hoặc chưa ghi nhận, chỉ ở buổi đã hoàn thành.
- Nhận xét và đề xuất cải thiện. Không nhập thông tin cá nhân không cần thiết.
- Có thể sửa hoặc xóa bản đánh giá của đúng buổi mình dạy. Mỗi buổi có tối đa một bản kết quả; cập nhật thay thế bản trước. Người học nhận thông báo chung khi gia sư lưu.

## Quy tắc tính

- Số buổi trong mẫu số là buổi **đã xác nhận** hoặc **đã hoàn thành** có ngày học trong khoảng đã chọn; không gồm buổi đang chờ, từ chối, hủy và buổi thiếu ngày.
- Tỷ lệ buổi = hoàn thành / số buổi trong mẫu số. Không có mẫu số hiển thị 0/0, không khẳng định mức thành tích.
- Bài tập: lấy trạng thái từ nhật ký của buổi hoàn thành. Chỉ trạng thái gia sư xác nhận (done) tính hoàn thành; đã đánh dấu nộp (submitted) chưa tính là hoàn thành.
- Điểm trung bình = tổng các điểm được gia sư ghi / số điểm đã ghi, thang 10. Điểm 0 thực được tính; điểm bỏ trống không được tính. Điểm trung bình theo ngày/kỳ dùng số bài chấm làm trọng số, không lấy trung bình các trung bình ngày không trọng số.
- Kết quả không được so sánh như đo lường năng lực thống nhất giữa các môn, hoặc trước/sau nếu bài kiểm tra khác nhau. Không tự chấm điểm bài kiểm tra trên dịch vụ ngoài.
- Mục tiêu và khóa học đã đăng ký phản ánh trạng thái hiện tại, không giới hạn theo ngày học. Đăng ký khóa học trực tuyến cũ gắn với tài khoản chính, không phải hồ sơ con; vì vậy chỉ tài khoản chính có số liệu khóa học.
- Báo cáo tổng hợp toàn bộ bản ghi đúng bộ lọc; danh sách chi tiết giới hạn 150 buổi gần nhất. Thu hẹp khoảng ngày để xem phần còn lại. Tối đa 100 mục tiêu cho mỗi hồ sơ.

## Cài đặt và dữ liệu

Ba bảng bổ sung được tạo tự động khi backend khởi động (ensureLearningProgress) theo kiểu thêm mới, không thay/xóa dữ liệu cũ. Giữ nguyên database/schema.sql, database/seed.sql, tên project Docker, MySQL và cổng 8080. Không cần nhập SQL thủ công vào volume đang dùng.

| Bảng | Khóa và chức năng |
| --- | --- |
| learning_results | request_id → tutor_requests; điểm, tiếp thu/tham gia, chuyên cần và nhận xét; một bản/buổi |
| learning_goals | id; liên kết student_id → users, child_id → family_children (nếu có), subject_id → subjects; chỉ tiêu và giá trị hiện tại |
| course_lesson_progress | (student_id, lesson_id); tự đánh dấu hoàn thành; chỉ có quyền ghi khi đã đăng ký đúng khóa học |

API /learning-progress chỉ cấp quyền học sinh và gia sư. Gia sư không được ghi đánh giá buổi của người khác hoặc buổi chưa hoàn thành, tài khoản quản trị không đọc nội dung này. Mục tiêu là dữ liệu riêng của học sinh/phụ huynh. Rút đồng ý hồ sơ con sẽ chặn đọc và ghi dữ liệu mới, kể cả truy cập qua thông báo. Xóa dữ liệu hồ sơ con qua quy trình riêng tư hiện có xóa nhật ký, kết quả và mục tiêu của đúng hồ sơ; các dữ liệu giao dịch, bản sao lưu và dữ liệu bên thứ ba vẫn theo phạm vi xử lý cũ. Xóa toàn bộ tài khoản là quy trình đối chiếu thủ công của hệ thống hiện tại; khi tài khoản bị xóa trong cơ sở dữ liệu, các khóa ngoại xóa dữ liệu phụ thuộc. Không gửi điểm, nhận xét hoặc mục tiêu học tập sang Google/AI hay mô-đun gợi ý.

## Kiểm thử

tests/learning-progress.mjs kiểm thử API trên DB cô lập (dữ liệu hư cấu, buổi học quá khứ được tạo chỉ trong fixture; không chỉnh dữ liệu người dùng). Bao gồm quyền, ràng buộc điểm, phạm vi ngày/hồ sơ, nhật ký và bài tập, mục tiêu, thu hồi đồng ý và xóa đúng hồ sơ, tính lặp khi khởi tạo, hoàn thành bài khóa học. tests/learning-progress-browser.py kiểm tra thao tác trên giao diện từ tài khoản gia sư/học sinh và chế độ in (cần fixture được tạo cùng DB). Chỉ chạy trên máy kiểm thử sử dụng cơ sở dữ liệu độc lập, không dùng bản đang chạy của người dùng.

Không tạo điểm hoặc nhận xét hư cấu trong dữ liệu của bản nâng cấp; người học có thể bắt đầu với trạng thái chưa có điểm và gia sư nhập đánh giá thật theo từng buổi.
