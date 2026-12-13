# Dịch vụ xếp hạng gia sư (tùy chọn)

Express vẫn là ứng dụng chính: đọc MySQL, kiểm tra quyền, lấy các gia sư đã duyệt
và còn hoạt động, rồi quyết định có gọi bộ xếp hạng nâng cao không. FastAPI không
kết nối MySQL, không xác thực người dùng, không giữ dữ liệu và không nhận email,
số điện thoại hay thông tin đăng nhập. Không mở cổng FastAPI ra internet khi triển
khai; cho Express kết nối qua mạng nội bộ. Khi dịch vụ tắt, lỗi hoặc vượt thời gian
chờ, Express dùng bộ gợi ý TypeScript.

## Phương pháp

Điểm số từ 0 đến 100, chuẩn hóa theo tổng trọng số của những tiêu chí có mặt.
Điểm chất lượng và kinh nghiệm luôn dùng; tiêu chí chưa nhập không làm tụt điểm.

| Tiêu chí | Trọng số | Cách tính |
|---|---:|---|
| Môn học | 30 | Tỷ lệ môn người học chọn được gia sư dạy |
| Khối lớp | 15 | Khớp mã khối lớp hoặc không |
| Khu vực | 10 | So sánh tên nơi ở sau chuẩn hóa Unicode và hoa/thường |
| Hình thức | 8 | Trực tuyến, trực tiếp hoặc gia sư hỗ trợ cả hai |
| Ngân sách | 10 | Điểm tối đa nếu trong ngân sách; giảm đến 0 khi vượt 30%; chưa công bố học phí không được cộng điểm |
| Mục tiêu | 12 | Độ tương đồng cosine giữa TF-IDF của mục tiêu và tiêu đề/môn/mục tiêu/giới thiệu của gia sư |
| Lịch rảnh | 10 | Tỷ lệ ca học mong muốn trùng lịch tuần |
| Đánh giá | 4 | Hiệu chỉnh về mốc 3,5/5 với trọng số 5 đánh giá |
| Kinh nghiệm | 1 | Tăng đến 10 năm |

TF-IDF sử dụng cụm 2–4 ký tự trong từng từ, giữ dấu tiếng Việt. Cách này tìm
**từ ngữ tương tự**, không hiểu ngữ nghĩa sâu và không phải AI tạo sinh; ví dụ
hồ sơ có “luyện IELTS Listening” có thể khớp yêu cầu “luyện thi IELTS Listening”.
Điểm là thứ hạng tương đối trên tập ứng viên, không phải xác suất học thành công.
Lịch rảnh tuần giúp xếp hạng, không thay thế kiểm tra trùng lịch khi đặt buổi cụ thể.

## API nội bộ

- `GET /health`: `{ "status": "ok", "algorithm": "weighted-content-char-tfidf" }`.
- `POST /rank`: tối đa 300 ứng viên mỗi yêu cầu; mã ứng viên không được lặp.
- Đầu ra `{ "items": [{ "id": 17, "score": 91, "reasons": ["Trong ngân sách"] }] }`.
  Ví dụ minh họa hình dạng, điểm thực tế do dịch vụ tính. Nếu hai ứng viên ngang
  điểm hiển thị, hệ thống xét điểm chưa làm tròn, số đánh giá rồi mã gia sư. Các
  tiêu chí bắt buộc (nếu có) phải do Express lọc trước, không dùng điểm thay cho lọc.

Ví dụ dữ liệu vào:

```json
{
  "criteria": {
    "subjectIds": [3],
    "gradeId": 10,
    "city": "Trà Vinh",
    "mode": "online",
    "budget": 200000,
    "goal": "Luyện IELTS Listening",
    "availability": [{"day": 2, "slot": "evening"}]
  },
  "candidates": [{
    "id": 17,
    "name": "Gia sư demo",
    "headline": "Luyện IELTS",
    "bio": "Ôn Listening và Writing",
    "subjects": ["Tiếng Anh"],
    "goals": ["Luyện thi"],
    "city": "Trà Vinh",
    "mode": "both",
    "price": 180000,
    "rating": 4.8,
    "reviews": 24,
    "experience": 4,
    "subjectIds": [3],
    "gradeIds": [10],
    "availability": [{"day": 2, "slot": "evening"}]
  }]
}
```

`day` nhận 2–8 (thứ Hai–Chủ nhật), `slot` nhận `morning`, `afternoon` hoặc
`evening`. Trường tiêu đề/giới thiệu có thể bỏ qua hoặc dùng chuỗi rỗng;
đầu vào lỗi trả HTTP 422. Khi chạy độc lập để kiểm thử:

```powershell
cd recommender
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```
