# Hồ sơ bổ sung nghiên cứu chuyên ngành CNTT: LearnBridge v4.9

Tên đề tài chính thức giữ nguyên: **Xây dựng hệ thống hỗ trợ tìm kiếm và gợi ý gia sư cho học sinh**. LearnBridge là tên sản phẩm, trước đây là TutorConnect. Tài liệu này bổ sung cho báo cáo v4.4; không thay thế các số liệu đã nêu rõ phiên bản trước đó.

## 1. Vấn đề nghiên cứu và đóng góp

Một người học cần gia sư phù hợp nhiều điều kiện, không chỉ theo mức độ phổ biến. Gợi ý dựa trên nội dung (CBF) có thể hoạt động khi mới có nhu cầu nhưng chưa có lịch sử [1]. Lọc cộng tác theo mục (item-based CF) tận dụng mối liên hệ trong tương tác của những người dùng khác [2], nhưng thưa dữ liệu làm tín hiệu kém ổn định. Phương pháp lai phối hợp ưu điểm của các nhóm phương pháp, không mặc định rằng lai luôn tốt hơn từng phương pháp [3].

Bản v4.9 giữ nguyên quy tắc bắt buộc/ưu tiên và quyền kiểm soát của người dùng, bổ sung ba đóng góp triển khai:

1. Tách nguồn dữ liệu ứng viên và mô hình xếp hạng thành thành phần độc lập. Thuật toán TypeScript được sử dụng trực tiếp trong thực nghiệm ngoài CSDL.
2. Điều chỉnh sức ảnh hưởng của lịch sử theo số hồ sơ làm mốc. Một hồ sơ đơn lẻ tạo tín hiệu yếu hơn nhiều hồ sơ. Giữ ngưỡng hỗ trợ CF và độ giới hạn khi cộng điểm. Có chế độ bỏ tín hiệu lịch sử, CF và phản hồi riêng để người học đối chiếu trên cùng nhu cầu.
3. Công khai thành phần điểm thực tế qua giải thích xếp hạng và cảnh báo giới hạn danh mục; thực nghiệm đối chứng 5 phương pháp, với độ đo top-K, phân nhóm cold/warm, phân tích độ thưa, khoảng chênh lệch lấy mẫu lại. Bằng chứng kiểm thử nghiệp vụ được tách khỏi bằng chứng chất lượng gợi ý.

Giả thiết: H1 — lọc bắt buộc và quyền riêng tư không bị phá vỡ khi cá nhân hóa; H2 — phương pháp lai thích nghi làm giảm tác động của lịch sử thưa mà vẫn duy trì khả năng gợi ý; H3 — giao diện giải thích có thể hỗ trợ quyết định của người dùng. H1 được kiểm chứng chức năng trên fixture; H2 chỉ được khảo sát trong giả lập, không có kết quả nhất quán trên cả 3 kịch bản; H3 cần khảo sát thực tế.

## 2. Mô hình thuật toán hiện thực

### 2.1. Lọc ứng viên

Kiểm tra tài khoản hoạt động và trạng thái gia sư đã phê duyệt. Điều kiện bắt buộc được kiểm tra trước xếp hạng; khi không đủ ứng viên, gợi ý nới tiêu chí, không tự nới. Với nhiều môn hoặc khung giờ đã chọn, điều kiện theo từng chiều yêu cầu trùng ít nhất một mục (không ngụ ý gia sư đáp ứng tất cả các môn/lịch). Giá được xác định theo môn đã chọn. Danh mục được xét tối đa 300 ứng viên, ưu tiên điều kiện bắt buộc trong SQL rồi kiểm lại trong bộ nhớ. Nếu vượt giới hạn, UI báo rõ; top 12 không đại diện toàn danh mục.

### 2.2. Content-Based và Popular

Điểm CBF = 100 × tổng(w_i × f_i) / tổng(w_i), làm tròn. Chỉ cộng trọng số tiêu chí đã nhập; đánh giá (10) và kinh nghiệm (5) luôn được xét. Trọng số nhóm môn 30, cấp lớp 15, địa phương 12, hình thức 8, học phí 10, lịch 10, mục tiêu từ khóa 10. Đánh giá được làm trơn bằng prior 4/5 trên 5 lượt để hồ sơ ít đánh giá không có điểm quá cực đoan; kinh nghiệm nghiêng dần đến tối đa ở 10 năm. Popular dùng đánh giá đã làm trơn, lượt xem chuẩn hóa và số đánh giá. Không có xác suất dự đoán đậu kỳ thi.

### 2.3. Collaborative Filtering và cá nhân hóa

Ma trận nhị phân user–tutor được hình thành từ tương tác đủ điều kiện của tài khoản khác đã tự nguyện bật chia sẻ. Cosine giữa hai gia sư a,b: n_ab / sqrt(n_a × n_b). Chỉ dùng khi n_ab ≥ 3; hệ số co rút n_ab/(n_ab+5), trọng số mốc yêu thích 1 và từng xem nhiều ngày 0,75. Chuẩn hóa theo tổng trọng số mốc; tổng cộng điểm CF C nằm trong [0,8]. Không mở rộng tập ứng viên, không đề xuất từ dữ liệu ngoài điều kiện bắt buộc.

Tín hiệu nội dung từ lịch sử B là điểm tương đồng mạnh nhất với hồ sơ đã lưu hoặc xem nhiều ngày theo môn, cấp và hình thức. V4.9 bổ sung h = min(1, m/3), m là số hồ sơ làm mốc hợp lệ, khi gợi ý theo hồ sơ nhu cầu; h=0 khi không có lịch sử. Nếu người học chủ động khám phá hồ sơ tương tự (chế độ interest-first) thì h=1 khi có mốc. Với yêu cầu nhập mới, B=0; CF chỉ dùng nếu đã bật. Không tự dùng lịch sử học, điểm số hay thông tin trẻ em cho CF.

Công thức score-first: S = base + h × min(10, B/2) + C − P, với P=15 nếu đã phản hồi không phù hợp. Nhóm chuyên môn IELTS/TOEIC (tier) xét trước; cùng nhóm sắp giảm dần S rồi hB+C−P. Interest-first (khám phá theo lịch sử hoặc không có tiêu chí) xét tier → hB+C−P → S. Hòa điểm giữ thứ tự ổn định từ xếp hạng cơ sở. H là quy tắc trọng số heuristic, không phải xác suất hay khoảng tin cậy. Chế độ criteria không dùng B, C, P; vẫn xét hồ sơ nhu cầu/mục tiêu đã lưu nếu người dùng không nhập yêu cầu mới.

Khi không đăng nhập, tắt lịch sử hoặc không đủ tương tác, không tạo tín hiệu cộng tác. Khi CF tạm lỗi, vẫn dùng xếp hạng cơ sở; trường trạng thái trong API cho biết lý do.

### 2.4. Cơ chế giải thích

Điểm cơ sở không đổi khi điều chỉnh hạng từ cá nhân hóa, từng thẻ liệt kê B đã điều chỉnh, C, P và S. Điểm S có thể vượt 100, không được gọi là độ chính xác của AI hoặc dự đoán tiến độ học tập. So sánh không thay đổi sự đồng ý đã lưu, không phát sinh vòng đo impression trong chế độ criteria. Tín hiệu người học khác chỉ xuất hiện ở mức tổng hợp; không trả danh tính/số đồng tương tác.

## 3. Phân tích thiết kế hướng đối tượng và kiến trúc dịch vụ

| Thành phần | Vai trò | Liên hệ thiết kế |
|---|---|---|
| Recommend.tsx | Thu thập tiêu chí, lựa chọn chế độ, hiển thị giải thích | Presentation |
| server.ts / recommendWithFit | Router Express, xác thực, giới hạn tần suất, kiểm tra schema, phản hồi riêng và DTO | Controller / application boundary |
| catalog.ts: recommendCore | Kiểm tra tiêu chí, điều phối hồ sơ, mốc, engine và dịch vụ tùy chọn | Định hướng Application Service |
| TutorCandidateRepository | Truy vấn hồ sơ đủ điều kiện và làm giàu dữ liệu theo lô | Repository; SQL có tham số |
| RecommendationEngine | Tiêm triển khai RecommendationStrategy, chọn base, sắp xếp, giải thích | Strategy, đóng gói, đa hình và tiêm phụ thuộc |
| ContentStrategy / PopularStrategy | Hai triển khai rank(c, tutors) | Trừu tượng hóa bằng interface |
| collaborative-model.ts / interest-model.ts | Cosine, shrinkage, tín hiệu tương đồng không cần HTTP/DB | Hàm thuần dễ unit test |
| collaborative.ts / personalization.ts | Thu tập dữ liệu lịch sử theo quyền và cửa sổ thời gian | Tách truy cập dữ liệu khỏi thuật toán |
| learning-progress.ts / BookingRequest | Nghiệp vụ kết quả học, trạng thái đặt lịch | Module dịch vụ học tập; entity điều khiển trạng thái |

SOLID được áp dụng ở phạm vi mô-đun: engine không chứa truy vấn SQL, repository không quyết định thứ hạng; thêm một strategy có thể giữ interface. Không khẳng định toàn mã nguồn tuân thủ SOLID tuyệt đối hoặc đã chuyển thành microservices. Express là API tập trung dạng modular monolith; FastAPI/Scikit-learn tùy chọn xếp hạng nội dung và dự phòng nội bộ, MySQL chung. Định hướng môn hướng dịch vụ: hợp đồng REST, phân quyền tại dịch vụ, tính tự trị tương đối theo module, timeout dự phòng dịch vụ Python; không tạo thêm mạng hoặc dịch vụ thừa chỉ để tăng số lượng API.

Sơ đồ Draw.io nền trắng chữ đen: [So-do-nghien-cuu-v49.drawio](v49-evidence/So-do-nghien-cuu-v49.drawio). Gồm KT-49, CL-49 và TN-49. Các sơ đồ tổng thể v4.4 cần cập nhật riêng khi thay thế báo cáo; không coi bộ 99 sơ đồ cũ là khớp toàn bộ v4.9. V4.9 không thêm bảng. V4.8 có learning_results, learning_goals, course_lesson_progress; v4.7 có account_security, account_recovery_codes, account_mfa_challenges, account_mail_tokens, account_security_events; các bảng runtime được tự tạo khi khởi động, không phải tất cả nằm trong schema.sql cơ sở.

## 4. Thực nghiệm và kết quả

Thiết kế đầy đủ tại [research/README.md](../research/README.md). Nghiên cứu dùng 120 hồ sơ tổng hợp và 552 truy vấn giả lập với seed 20261227. Đây là tập tổng hợp có giả định về sở thích, không phải 552 người dùng thật. Nhãn theo tương tác giai đoạn giữ lại; không dùng giai đoạn này để tính trọng số hay ma trận. Cơ chế khống chế h được hình thành từ lý luận tín hiệu ít mốc; thử một seed phát triển trước, báo cáo seed khác cố định, không chọn seed có kết quả tốt nhất. Tham số h là heuristic chứ chưa học tối ưu.

**Bảng 1. Kết quả NDCG@5 (macro-average theo truy vấn, nhãn nhị phân) [4].**

| Kịch bản | N | Popular | Content | CF | Hybrid v4.8 | Hybrid v4.9 |
|---|---:|---:|---:|---:|---:|---:|
| Sở thích nhất quán tương đối | 240 | 0,2473 | 0,3413 | 0,2717 | 0,3423 | 0,3422 |
| Dữ liệu thưa | 72 | 0,2178 | 0,3297 | 0,2178 | 0,3235 | 0,3261 |
| Tín hiệu yếu | 240 | 0,3038 | 0,3888 | 0,2666 | 0,3897 | 0,3895 |

**Bảng 2. Kết quả Hybrid v4.9 tại K=5.**

| Kịch bản | Precision | Recall | NDCG | Coverage |
|---|---:|---:|---:|---:|
| Sở thích nhất quán | 0,2317 | 0,3962 | 0,3422 | 0,9417 |
| Dữ liệu thưa | 0,2361 | 0,4063 | 0,3261 | 0,7500 |
| Tín hiệu yếu | 0,2650 | 0,4469 | 0,3895 | 0,9417 |

![Biểu đồ NDCG chỉ trên dữ liệu mô phỏng](v49-evidence/ndcg5-comparison.png)

Phân tích: ở kịch bản thưa, không có truy vấn đủ CF; giảm trọng số lịch sử cải thiện NDCG@5 so với công thức v4.8 khoảng 0,0025 nhưng vẫn kém CBF khoảng 0,0037. Ở hai kịch bản còn lại hybrid v4.9 gần v4.8, và hơi cao hơn Content; khoảng bootstrap 95% của chênh lệch với Content lần lượt xấp xỉ [-0,0025; 0,0037], [-0,0110; 0], [-0,0038; 0,0057]. Các khoảng bao gồm 0 hoặc chạm 0; không có căn cứ khẳng định v4.9 thắng chắc. Trong nhóm cold (111 truy vấn) Hybrid và Content cho cùng kết quả ở cả 3 kịch bản; điều này phù hợp quy tắc dự phòng. Coverage không phải độ chính xác. Phân tích này không chứng minh cải thiện điểm học sinh, trải nghiệm thật hay giảm thời gian tìm kiếm.

Dữ liệu và kết quả có thể tái lập: research/results/dataset.json, metrics.csv, per-user.csv, paired-differences.csv. K=3,5,10, nhóm all/warm/cold, 5 phương pháp đều có số liệu. Truy vấn chấm điểm thực tế cần nhãn do người đánh giá độc lập lập trước; mẫu JSON trống và script evaluate-labels.mjs để ghi nhận sau.

### 4.1. Kiểm tra đáp ứng API

Đo HTTP loopback bằng Node.js v24.24.0 và MariaDB (phiên bản ghi trong performance.json), không phải máy Windows hoặc hệ thống public. Hai quy mô: 11 gia sư hoạt động đã duyệt, và 346 sau bổ sung 335 hồ sơ giả lập. Một lượt làm nóng/endpoint/quy mô, 5 lượt đo lần lượt ở độ đồng thời 1 và 5. Chế độ criteria-only, không Python/CF. P95 nearest-rank với n=5 tương đương giá trị lớn nhất, mang tính khảo sát.

| API / số hồ sơ | C=1 P50 (ms) | C=1 P95 (ms) | C=5 P50 (ms) | C=5 P95 (ms) |
|---|---:|---:|---:|---:|
| GET /tutors?subjectId=1, 11 | 18,5 | 22,9 | 39,0 | 43,0 |
| POST /recommend, 11 | 10,3 | 11,0 | 25,3 | 31,0 |
| GET /tutors?subjectId=1, 346 | 10,6 | 13,4 | 11,6 | 13,8 |
| POST /recommend, 346 | 42,3 | 50,6 | 188,3 | 227,8 |

40 yêu cầu đo đều thành công, kết quả đề xuất giữ tiêu chí bắt buộc, cảnh báo giới hạn 300 khi phát hiện danh mục lớn. Các độ trễ là quan sát phụ thuộc máy, cache, truy vấn và mức tải; không kết luận tăng tốc so với v4.8 vì chưa đo đối chứng cùng điều kiện, không suy ra SLA hoặc khả năng phục vụ đồng thời lâu dài. Chi phí của CF, TLS, mạng WAN, tải tệp và người dùng đồng thời thật chưa được đo trong thử nghiệm này. Ghép nhóm dữ liệu thay cho quét mảng lặp làm giảm độ phức tạp phần enrich; chi phí SQL vẫn phụ thuộc chỉ mục và dữ liệu.

## 5. Kết luận và hướng phát triển

Hệ thống đã bổ sung thành phần giải thích xếp hạng, chế độ đối chiếu và cơ chế giảm ảnh hưởng của lịch sử ít mốc; giữ các nghiệp vụ từ tìm kiếm đến theo dõi kết quả. Thiết kế mô-đun và bộ thực nghiệm tái lập giúp kiểm tra được giả thiết, đồng thời bộc lộ giới hạn khi dữ liệu tương tác ít. Hướng tiếp theo là thu thập nhãn phù hợp và phản hồi từ người dùng trưởng thành có đồng ý, xác định và kiểm định trọng số trên tập validation riêng, tải thử trong môi trường Docker/MySQL đích, kiểm tra bảo mật công khai, và cập nhật hồ sơ thiết kế đầy đủ theo đúng phiên bản bảo vệ.

## Tài liệu tham khảo bổ sung (đánh số lại theo thứ tự xuất hiện trong báo cáo chính)

[1] P. Lops, M. de Gemmis, and G. Semeraro, “Content-based Recommender Systems: State of the Art and Trends,” in *Recommender Systems Handbook*, Springer, 2011, pp. 73–105. [Springer](https://link.springer.com/book/10.1007/978-0-387-85820-3).
[2] B. Sarwar, G. Karypis, J. Konstan, and J. Riedl, “Item-based collaborative filtering recommendation algorithms,” in *Proceedings of the 10th International Conference on World Wide Web*, 2001, pp. 285–295. [doi:10.1145/371920.372071](https://doi.org/10.1145/371920.372071).
[3] R. Burke, “Hybrid Recommender Systems: Survey and Experiments,” *User Modeling and User-Adapted Interaction*, vol. 12, pp. 331–370, 2002. [doi:10.1023/A:1021240730564](https://doi.org/10.1023/A:1021240730564).
[4] K. Järvelin and J. Kekäläinen, “Cumulated gain-based evaluation of IR techniques,” *ACM Transactions on Information Systems*, vol. 20, no. 4, pp. 422–446, 2002. [doi:10.1145/582415.582418](https://doi.org/10.1145/582415.582418).
