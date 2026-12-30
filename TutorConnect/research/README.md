# Phòng thực nghiệm hệ gợi ý LearnBridge v4.9

**Dữ liệu thực nghiệm sinh bằng chương trình, không phải hành vi học viên thật.** Chạy hoàn toàn offline, không đọc MySQL, không gọi API bên ngoài, không tải dữ liệu cá nhân.

## Chạy lại

Tại thư mục chứa compose.yaml (Node.js >=22):

```powershell
npm --prefix backend ci
npm --prefix backend run build
node research/evaluate.mjs research/results 20261227
```

Kết quả: dataset.json (hồ sơ và tương tác giả lập), metrics.csv (chỉ số tổng theo K, nhóm người dùng và phương pháp), per-user.csv (từng truy vấn), summary.json, paired-differences.csv (chênh lệch NDCG@5, lấy mẫu lại theo từng truy vấn). Seed cố định tạo dữ liệu và kết quả xếp hạng xác định. Không đưa script này vào DB đang chạy. Có thể sử dụng seed khác để kiểm tra độ nhạy, không chọn riêng seed có điểm đẹp.

## Thiết kế

- 120 hồ sơ giả lập thuộc 6 môn, học phí, cấp lớp, địa phương, hình thức khác nhau; 552 nhu cầu độc lập thuộc 3 kịch bản (240 + 72 + 240). 20% theo chỉ số (111/552) không có tương tác trước ngày 15. Mỗi hồ sơ người học có 2–4 lượt quan tâm tương lai làm nhãn nhị phân.
- Ngày 1–14 chỉ dành cho tín hiệu huấn luyện / tham chiếu; ngày 15–21 là holdout. Gia sư đã xuất hiện trong lịch sử cá nhân bị loại khỏi tập ứng viên *thực nghiệm khám phá mới*; không phải tất cả màn hình LearnBridge đều loại gia sư đã xem. Tất cả phương pháp dùng cùng tập ứng viên đủ môn; các tiêu chí ngân sách/cấp/khu vực/hình thức là ưu tiên trong kịch bản này.
- Popular: điểm phổ biến từ PopularStrategy của mã nguồn (lượt xem lấy số tương tác training), Content: điểm nội dung có trọng số thật; CF: điểm item-item từ hàm collaborativeScores, khi không có hoặc bằng điểm dùng Popular; Hybrid-v48: công thức v4.8, Hybrid: công thức v4.9 có hệ số số lượng hồ sơ. Cả hai hybrid dùng cùng similarity và công thức rank engine. Mô phỏng các yêu cầu xuất phát từ hồ sơ nhu cầu, không xét ưu tiên IELTS, phản hồi, dịch vụ Python hoặc xung đột lịch theo ngày.
- CF lấy riêng tương tác của **người khác**, không đọc tương tác holdout; giả định toàn bộ người có lịch sử tham gia đã cho phép. Biến phong cách ẩn chỉ sử dụng để sinh tương tác, không dùng ở mô hình xếp hạng.
- Precision@K = số mục có nhãn phù hợp trong top K / K; Recall@K = số nhãn phù hợp trong top K / tổng nhãn phù hợp; DCG@K = tổng rel_i/log2(i+1); NDCG = DCG/IDCG, rel ∈ {0,1}; HitRate = tỷ lệ truy vấn có ít nhất một hit; Coverage = số gia sư khác nhau xuất hiện top K / hợp các ứng viên đủ điều kiện trong nhóm.
- K = 3, 5, 10; macro-average theo truy vấn, không lấy tương tác tương lai để tính điểm. Khoảng bootstrap 95% của chênh lệch NDCG@5 lấy 1.000 mẫu theo truy vấn cặp; chỉ mô tả độ biến động nội bộ mô phỏng, không phải kết luận thống kê cho toàn bộ học viên Việt Nam.

## Thực nghiệm người dùng thật (chưa thực hiện)

1. Tạo riêng bộ hồ sơ ẩn danh; dùng mã T1, T2,… và truy vấn Q1, Q2,…; không dùng tên thật, email, ảnh trẻ em. Chỉ đưa dữ liệu đã có đồng ý vào phân tích.
2. Định trước tiêu chí phù hợp và nhờ 2 người đánh giá độc lập toàn bộ tập ứng viên cho mỗi truy vấn trước khi xem thứ tự mô hình. Thống nhất điểm bất đồng; ghi lại quy tắc nhãn. Chỉ tính Recall trên tập đã gán nhãn đầy đủ.
3. Với cùng một nhu cầu, cùng tập ứng viên, lưu top 5 hoặc hơn từ chế độ “Chỉ theo tiêu chí” và “Kết hợp cá nhân hóa”. Không dùng trường điểm mô hình làm nhãn đúng. Lưu judgments.json (mã truy vấn, eligible: toàn bộ mã T, relevant: danh sách mã T được đánh giá phù hợp, rankings: {criteria: [mã…], hybrid: [mã…]}). Mẫu trống có chủ ý, không có kết quả giả.
4. Chạy `node research/evaluate-labels.mjs judgments.json observed-metrics.csv`. Dữ liệu phải có ít nhất 5 ứng viên và 1 nhãn phù hợp/truy vấn; truy vấn không có nhãn phù hợp cần ghi riêng tỷ lệ không có kết quả chứ không cộng vào Recall/NDCG. Không gộp kết quả với metrics.csv mô phỏng.
5. Với người dùng trưởng thành tình nguyện, đối trọng thứ tự hai chế độ (A–B/B–A). Nhiệm vụ: tìm gia sư đúng môn/lớp/ngân sách; tìm người học IELTS; giải thích lựa chọn; tìm học liệu môn đã đăng ký; xem tiến độ. Đo từ lúc nhận nhiệm vụ đến lúc hoàn thành, ghi success/time/errors/confidence vào usability-template.csv. So sánh thời gian của lượt thành công và tỷ lệ thất bại riêng. Không thu dữ liệu trẻ em nếu chưa đủ điều kiện đồng ý.
