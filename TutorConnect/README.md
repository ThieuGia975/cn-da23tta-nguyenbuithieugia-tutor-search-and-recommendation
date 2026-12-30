<div align="center">

<img src="TutorConnect/frontend/public/learnbridge-192.png" alt="LearnBridge" width="104" />

# LearnBridge

### HỆ THỐNG HỖ TRỢ TÌM KIẾM VÀ GỢI Ý GIA SƯ CHO HỌC SINH

**Kết nối tri thức · Cá nhân hóa việc học · Đồng hành cùng người học**

<img src="https://img.shields.io/badge/Release-v4.9.2-0061EF?style=for-the-badge" alt="Phiên bản v4.9.2" />
<img src="https://img.shields.io/badge/IT-Capstone-174A7E?style=for-the-badge" alt="Đồ án chuyên ngành CNTT" />
<img src="https://img.shields.io/badge/Environment-Localhost-0D9488?style=for-the-badge" alt="Môi trường localhost" />

<br />

[Giới thiệu](#gioi-thieu) · [Chức năng](#chuc-nang) · [Công nghệ](#cong-nghe) · [Kiến trúc](#kien-truc) · [Cài đặt](#cai-dat) · [Tài liệu](#tai-lieu)

</div>

---

## 🎓 Thông tin đồ án

| Nội dung | Thông tin |
| :--- | :--- |
| **Tên đề tài** | Xây dựng hệ thống hỗ trợ tìm kiếm và gợi ý gia sư cho học sinh |
| **Tên sản phẩm** | LearnBridge (tên kỹ thuật trước đây: TutorConnect) |
| **Đơn vị đào tạo** | Đại học Trà Vinh |
| **Trường / Khoa** | Trường Kỹ thuật và Công nghệ · Khoa Công nghệ thông tin |
| **Sinh viên thực hiện** | Nguyễn Bùi Thiếu Gia |
| **Mã số sinh viên** | 110123010 |
| **Lớp** | DA23TTA |
| **Giảng viên hướng dẫn** | ThS. Võ Thành C |
| **Năm thực hiện** | 2026 |

<a id="gioi-thieu"></a>

## 01 · Giới thiệu

LearnBridge là ứng dụng web hỗ trợ học sinh và phụ huynh tìm kiếm gia sư phù hợp với môn học, cấp lớp, khu vực, ngân sách, hình thức và mục tiêu học tập. Hệ thống kết hợp tìm kiếm theo điều kiện, gợi ý cá nhân hóa và trợ lý tìm kiếm bằng ngôn ngữ tự nhiên để hỗ trợ người dùng lựa chọn gia sư.

Phạm vi không chỉ dừng lại ở việc kết nối. LearnBridge hỗ trợ đặt lịch, quản lý học phí, khóa học, học liệu, bài tập, trao đổi và theo dõi kết quả học tập; đồng thời cung cấp công cụ kiểm duyệt và quản trị hệ thống.

**Mục tiêu nghiên cứu:** xây dựng và đánh giá hệ thống gợi ý gia sư kết hợp nhiều nguồn tín hiệu, có khả năng giải thích kết quả và xử lý trường hợp người dùng mới hoặc ít dữ liệu tương tác.

<a id="chuc-nang"></a>

## 02 · Chức năng nổi bật

<table>
  <tr>
    <td width="50%"><b>🔎 Tìm kiếm &amp; gợi ý</b><br />Bộ lọc chi tiết, so sánh, yêu thích, gợi ý theo nhu cầu và lịch sử tương tác.</td>
    <td width="50%"><b>💬 Trợ lý &amp; trao đổi</b><br />Tìm kiếm bằng câu tiếng Việt, nhắn tin, thu hồi tin nhắn và nhóm học.</td>
  </tr>
  <tr>
    <td><b>📅 Đặt lịch &amp; học phí</b><br />Lịch học, giữ chỗ, gói buổi học, học phí theo môn và xác nhận thanh toán mô phỏng.</td>
    <td><b>📚 Học liệu &amp; khóa học</b><br />Tài liệu, hình ảnh, video và bài học miễn phí hoặc giới hạn theo gia sư, môn đăng ký.</td>
  </tr>
  <tr>
    <td><b>📝 Bài tập &amp; đánh giá</b><br />Nộp bài dạng tệp, quản lý theo môn, chấm điểm, nhận xét và yêu cầu làm lại.</td>
    <td><b>📊 Tiến độ &amp; quản trị</b><br />Biểu đồ kết quả, mục tiêu học tập, duyệt hồ sơ, phân quyền và xử lý báo cáo vi phạm.</td>
  </tr>
</table>

### Các nhóm người dùng

| Học sinh / Phụ huynh | Gia sư | Quản trị viên |
| :--- | :--- | :--- |
| Đăng ký, quản lý hồ sơ | Hồ sơ và minh chứng chuyên môn | Duyệt hồ sơ, minh chứng |
| Tìm kiếm, gợi ý, so sánh | Quản lý môn dạy và học phí | Quản lý người dùng, phân quyền |
| Đặt lịch, học phí, khóa học | Xác nhận và quản lý lịch dạy | Duyệt nội dung, khóa học |
| Học liệu, bài tập, nộp tệp | Giao bài, chấm điểm, nhận xét | Xử lý vi phạm, tranh chấp |
| Theo dõi tiến độ và mục tiêu | Quản lý nhóm, doanh thu | Thống kê, nhật ký quản trị |
| Lịch cá nhân, chat, thông báo | Lịch cá nhân, chat, thông báo | Giám sát an toàn hệ thống |

### Quy trình học tập

```mermaid
flowchart LR
  A["Nhu cầu học tập"] --> B["Tìm kiếm và gợi ý gia sư"]
  B --> C["Chọn gia sư, môn và lịch"]
  C --> D["Xác nhận lịch, học phí"]
  D --> E["Buổi học và học liệu"]
  E --> F["Nộp bài, chấm điểm"]
  F --> G["Tiến độ và kết quả"]
```

<a id="cong-nghe"></a>

## 03 · Công nghệ và công cụ

### Ngôn ngữ và nền tảng phát triển

<div align="center">
<table>
  <tr>
    <td align="center" width="25%"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/typescript/typescript-original.svg" width="44" alt="TypeScript" /><br /><b>TypeScript</b><br /><sub>Ngôn ngữ chính</sub></td>
    <td align="center" width="25%"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/react/react-original.svg" width="44" alt="React" /><br /><b>React</b><br /><sub>Giao diện web</sub></td>
    <td align="center" width="25%"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/vitejs/vitejs-original.svg" width="44" alt="Vite" /><br /><b>Vite</b><br /><sub>Build frontend</sub></td>
    <td align="center" width="25%"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/tailwindcss/tailwindcss-original.svg" width="44" alt="Tailwind CSS" /><br /><b>Tailwind CSS</b><br /><sub>Hệ thống giao diện</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/nodejs/nodejs-original.svg" width="44" alt="Node.js" /><br /><b>Node.js</b><br /><sub>Runtime máy chủ</sub></td>
    <td align="center"><img src="https://img.shields.io/badge/Express-404D59?style=for-the-badge&amp;logo=express&amp;logoColor=white" height="28" alt="Express" /><br /><b>Express</b><br /><sub>REST API &amp; nghiệp vụ</sub></td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/mysql/mysql-original.svg" width="44" alt="MySQL" /><br /><b>MySQL</b><br /><sub>Cơ sở dữ liệu</sub></td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/python/python-original.svg" width="44" alt="Python" /><br /><b>Python</b><br /><sub>Dịch vụ gợi ý tùy chọn</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/fastapi/fastapi-original.svg" width="44" alt="FastAPI" /><br /><b>FastAPI</b><br /><sub>API gợi ý tùy chọn</sub></td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/scikitlearn/scikitlearn-original.svg" width="44" alt="scikit-learn" /><br /><b>scikit-learn</b><br /><sub>Xếp hạng tùy chọn</sub></td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/docker/docker-original.svg" width="44" alt="Docker" /><br /><b>Docker</b><br /><sub>Đóng gói và triển khai</sub></td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.17.0/icons/git/git-original.svg" width="44" alt="Git" /><br /><b>Git</b><br /><sub>Quản lý phiên bản</sub></td>
  </tr>
</table>

<img src="https://img.shields.io/badge/VS_Code-007ACC?style=for-the-badge&amp;logo=visualstudiocode&amp;logoColor=white" alt="Visual Studio Code" />
<img src="https://img.shields.io/badge/GitHub-24292F?style=for-the-badge&amp;logo=github&amp;logoColor=white" alt="GitHub" />
<img src="https://img.shields.io/badge/Figma-F24E1E?style=for-the-badge&amp;logo=figma&amp;logoColor=white" alt="Figma" />
<img src="https://img.shields.io/badge/Draw.io-F08705?style=for-the-badge&amp;logo=diagramsdotnet&amp;logoColor=white" alt="Draw.io" />

</div>

| Thành phần | Công nghệ / phương pháp |
| :--- | :--- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js 22, Express, TypeScript, REST API |
| Cơ sở dữ liệu | MySQL 8.4; schema, khóa ngoại và giao dịch |
| Xác thực &amp; bảo mật | JWT, Argon2id, tương thích bcrypt, HttpOnly cookie, Helmet, TOTP |
| Thời gian thực | WebSocket cho trò chuyện riêng; SSE cho cập nhật nhóm |
| Hệ gợi ý mặc định | TypeScript: gợi ý theo nội dung, lọc cộng tác, phổ biến và mô hình lai |
| Dịch vụ tùy chọn | Python, FastAPI, scikit-learn; Google Workspace, OAuth |
| Thiết kế | Figma (prototype), Draw.io (Use Case, ERD, UML, kiến trúc và luồng) |
| Đóng gói &amp; vận hành | Docker, Docker Compose; cấu hình thử nghiệm Render |
| Quản lý &amp; kiểm thử | Git, GitHub, Node test runner; kiểm thử API và trình duyệt |

Vercel và Render là hướng triển khai thử nghiệm; hướng dẫn bên dưới chạy ứng dụng bằng Docker trên máy cá nhân, không yêu cầu tài khoản dịch vụ đám mây.

<a id="kien-truc"></a>

## 04 · Kiến trúc hệ thống

LearnBridge sử dụng kiến trúc web phân tầng, backend tổ chức theo các mô-đun nghiệp vụ, kết hợp dịch vụ xếp hạng tùy chọn. Frontend được build bằng Vite và phục vụ cùng API qua Express khi chạy Docker.

```mermaid
flowchart TB
  subgraph U["Người dùng"]
    S["Học sinh / Phụ huynh"]
    T["Gia sư"]
    A["Quản trị viên"]
  end
  S --> UI
  T --> UI
  A --> UI
  UI["React · TypeScript · Tailwind CSS"]
  UI -->|"HTTP / REST / WebSocket"| API
  subgraph WEB["Web container · Node.js / Express :3000"]
    API["API và xác thực / phân quyền"]
    API --> BUSINESS["Mô-đun nghiệp vụ"]
    API --> RANK["RecommendationEngine"]
    BUSINESS --> REPO["Truy cập dữ liệu"]
    RANK --> REPO
  end
  REPO --> DB[("MySQL :3306")]
  BUSINESS --> OBJ[("Kho tệp riêng")]
  RANK -. "Tùy chọn /rank" .-> PY["Python · FastAPI :8000"]
  BUSINESS -. "Khi được cấu hình" .-> GOOGLE["Google Workspace / OAuth"]
```

### Điểm nhấn kỹ thuật

- **Tách lớp và trách nhiệm:** mô-đun xác thực, hồ sơ, tìm kiếm, gợi ý, đặt lịch, học liệu, bài tập, thanh toán và quản trị.
- **Hệ gợi ý có khả năng giải thích:** `RecommendationEngine`, `TutorCandidateRepository` và các chiến lược chấm điểm giúp tách truy xuất dữ liệu khỏi xử lý xếp hạng.
- **Bảo vệ dữ liệu:** phân quyền theo vai trò và người sở hữu; kiểm tra truy cập tệp theo quan hệ học tập; mã hóa kho tệp riêng.
- **Cài đặt tái lập:** Docker Compose quản lý web, MySQL và dịch vụ Python tùy chọn; dữ liệu bền vững qua volume.

## 05 · Phương pháp gợi ý

| Phương pháp | Vai trò |
| :--- | :--- |
| Popularity-based | Dùng tín hiệu phổ biến làm mốc đối chiếu hoặc phương án khi lịch sử không đủ. |
| Content-based | Xếp hạng theo độ phù hợp về môn, cấp lớp, học phí, địa điểm, lịch và các tiêu chí khác. |
| Collaborative filtering | Tìm gia sư tương tự theo tín hiệu tương tác của người học, khi có đủ dữ liệu và sự đồng ý. |
| Hybrid | Kết hợp điểm nội dung, sở thích, tín hiệu cộng tác và phản hồi; giảm ảnh hưởng lịch sử khi dữ liệu còn thưa. |
| NLP theo luật | Trích xuất nhu cầu từ câu tiếng Việt; tìm kết quả phù hợp hoặc đề xuất gần đúng khi không có kết quả chính xác. |

```mermaid
flowchart TD
  A["Nhu cầu và truy vấn của người học"] --> B["Chuẩn hóa tiêu chí"]
  B --> C["Lọc điều kiện bắt buộc"]
  C --> D["Tập gia sư phù hợp"]
  D --> E["Điểm nội dung"]
  D --> F["Lịch sử / yêu thích"]
  D --> G["Lọc cộng tác khi đủ tín hiệu"]
  E --> H["Xếp hạng lai"]
  F --> H
  G --> H
  H --> I["Danh sách Top-K và lý do gợi ý"]
```

### Đánh giá thực nghiệm

<div align="center">

| 120 | 552 | 5 | 3 |
| :---: | :---: | :---: | :---: |
| Hồ sơ gia sư **giả lập** | Truy vấn **giả lập** | Phương pháp so sánh | Kịch bản dữ liệu |

</div>

Thực nghiệm v4.9 sử dụng Precision@K, Recall@K, NDCG@K, Hit Rate và Coverage tại K = 3, 5, 10. Dữ liệu được sinh có kiểm soát để đánh giá hành vi xếp hạng trong các điều kiện khác nhau, không phải khảo sát người dùng thực tế. Mô hình lai không luôn vượt phương pháp dựa trên nội dung, đặc biệt khi lịch sử tương tác còn thưa.

Bản v4.9.2 được kiểm thử riêng trên môi trường Linux với **37/37 unit test**, **5 nhóm kiểm thử API bài tập** và **3 nhóm kiểm thử trình duyệt** đạt. Đây là kết quả từ các kịch bản kiểm thử tách biệt, không khẳng định mọi môi trường hoặc dữ liệu thực tế đều có kết quả tương tự.

<a id="cai-dat"></a>

## 06 · Cài đặt và chạy

> [!IMPORTANT]
> Hướng dẫn áp dụng cho mã nguồn v4.9.2 đã đồng bộ đầy đủ. Trong kho này, tên thư mục mã nguồn vẫn là `TutorConnect`. Dùng cổng **8080** như cấu hình mặc định.

### Yêu cầu

- Git, Docker Desktop và Docker Compose v2.
- Windows PowerShell (hoặc terminal tương đương).
- Docker Desktop đang chạy; không cần cài MySQL hoặc Node.js trực tiếp nếu dùng Docker.

### Bước 1 — Tải mã nguồn

```powershell
git clone https://github.com/ThieuGia975/cn-da23tta-nguyenbuithieugia-tutor-search-and-recommendation.git
```

```powershell
cd cn-da23tta-nguyenbuithieugia-tutor-search-and-recommendation\TutorConnect
```

```powershell
Test-Path .\compose.yaml
```

Kết quả cần là `True`.

### Bước 2 — Khởi động hệ thống

**Cài đặt lần đầu trên Windows:** script tạo `.env` với khóa riêng nếu chưa tồn tại, sau đó build và chạy Docker.

```powershell
powershell -ExecutionPolicy Bypass -File .\run-windows.ps1
```

**Nếu đã có `.env` và dữ liệu:** giữ nguyên cấu hình hiện tại, chạy:

```powershell
docker compose up -d --build
```

### Bước 3 — Kiểm tra và truy cập

```powershell
docker compose ps
```

| Cổng truy cập | Địa chỉ |
| :--- | :--- |
| Trang chủ | [http://localhost:8080](http://localhost:8080) |
| Học sinh / Phụ huynh | [http://localhost:8080/login/student](http://localhost:8080/login/student) |
| Gia sư | [http://localhost:8080/login/tutor](http://localhost:8080/login/tutor) |
| Quản trị viên | [http://127.0.0.1:8080/admin/login](http://127.0.0.1:8080/admin/login) |
| Kiểm tra API | [http://localhost:8080/api/health](http://localhost:8080/api/health) |

Hai địa chỉ `localhost` và `127.0.0.1` cho phép tách phiên người dùng và quản trị trên cùng cổng 8080.

### Tài khoản kiểm thử cục bộ

Chỉ sử dụng với dữ liệu khởi tạo mới; mật khẩu của cơ sở dữ liệu đã sử dụng có thể khác.

| Vai trò | Tài khoản mẫu | Mật khẩu mẫu |
| :--- | :--- | :--- |
| Học sinh / phụ huynh | `lananh@giasu.local` | `password` |
| Gia sư | `triet@giasu.local` | `password` |
| Quản trị viên | `admin@giasu.local` | `password` |

> [!CAUTION]
> Các tài khoản mẫu chỉ phục vụ kiểm thử cục bộ. Không công khai hệ thống chứa tài khoản mẫu, dữ liệu cá nhân hoặc khóa bí mật. Thanh toán mặc định là mô phỏng, không phát sinh giao dịch tiền thật.

<details>
<summary><b>⚙️ Cấu hình bổ sung và xử lý lỗi</b></summary>

<br />

| Biến môi trường | Ý nghĩa |
| :--- | :--- |
| `WEB_PORT=8080` | Cổng web phía máy người dùng |
| `APP_BASE_URL=http://localhost:8080` | URL gốc |
| `AUTH_MODE=local` | Chế độ xác thực cục bộ |
| `PAYMENT_MODE=demo` | Thanh toán thử nghiệm |
| `RECOMMENDER_URL=` | Để trống khi sử dụng bộ gợi ý TypeScript mặc định |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Workspace nếu được cấu hình |

Để bật dịch vụ Python, chỉnh `RECOMMENDER_URL=http://recommender:8000` trong `.env` rồi chạy:

```powershell
docker compose --profile python up -d --build
```

Kiểm tra khi có lỗi:

```powershell
docker compose ps -a
```

```powershell
docker compose logs --tail 100 web
```

```powershell
docker compose logs --tail 100 db
```

Nếu trang không thay đổi sau cập nhật, xác nhận đúng thư mục đang chiếm cổng 8080, build lại đúng bản và nhấn Ctrl + F5. Không chạy song song hai bản tại cùng cổng.

```powershell
docker compose down
```

Lệnh này dừng các container, giữ volume. **Không dùng `docker compose down -v`** nếu cần giữ dữ liệu và tệp đã tải lên. Docker nạp `schema.sql` rồi `seed.sql` khi tạo cơ sở dữ liệu mới; không nhập lại vào dữ liệu đang sử dụng.

</details>

<a id="tai-lieu"></a>

## 07 · Tổ chức kho mã nguồn và hồ sơ đồ án

Cấu trúc mã nguồn và các thư mục hồ sơ theo quy định nộp đồ án:

```text
.
├── README.md                         # Giới thiệu và hướng dẫn
├── TutorConnect/                     # Mã nguồn ứng dụng
│   ├── frontend/                     # Giao diện React
│   ├── backend/                      # REST API và nghiệp vụ
│   ├── database/
│   │   ├── schema.sql                # Cấu trúc cơ sở dữ liệu
│   │   └── seed.sql                  # Dữ liệu khởi tạo
│   ├── recommender/                  # Dịch vụ gợi ý Python
│   ├── research/                     # Thực nghiệm hệ gợi ý
│   ├── docs/                         # Tài liệu kỹ thuật
│   ├── scripts/                      # Công cụ vận hành
│   ├── tests/                        # Kiểm thử hệ thống
│   ├── API.md                        # Đặc tả API
│   ├── Dockerfile
│   ├── compose.yaml
│   └── .env.example
├── progress-report/                  # Báo cáo tiến độ (bắt buộc)
└── thesis/                           # Hồ sơ đồ án (bắt buộc)
    ├── doc/                          # Văn bản Word (.doc/.docx)
    ├── pdf/                          # Tài liệu PDF
    ├── html/                         # Tài liệu dạng web
    ├── abs/                          # Slide, video hoặc tệp báo cáo
    └── refs/                         # Tài liệu tham khảo
```

### Báo cáo tiến độ

| Giai đoạn | Tài liệu |
| :--- | :--- |
| Lần 1 | [Báo cáo tiến độ lần 1](progress-report/BAO_CAO_TIEN_DO_LAN_1.docx) |
| Lần 2 | [Báo cáo tiến độ lần 2](progress-report/BAO_CAO_TIEN_DO_LAN_2.docx) |
| Lần 3 | [Báo cáo tiến độ lần 3](progress-report/BAO_CAO_TIEN_DO_LAN_3.docx) |
| Lần 4 | [Báo cáo tiến độ lần 4](progress-report/BAO_CAO_TIEN_DO_LAN_4.docx) |

### Hồ sơ báo cáo chuyên ngành

| Thư mục | Nội dung lưu trữ |
| :--- | :--- |
| `thesis/doc/` | Báo cáo chuyên ngành và tài liệu văn bản |
| `thesis/pdf/` | Báo cáo PDF, sơ đồ hoặc poster PDF |
| `thesis/html/` | Tài liệu web, bản xem HTML nếu có |
| `thesis/abs/` | Slide bảo vệ, video trình diễn và tệp báo cáo liên quan |
| `thesis/refs/` | Tài liệu đã sử dụng khi nghiên cứu, được đặt tên theo quy ước tài liệu tham khảo |

*Các thư mục `thesis/` trên là cấu trúc nộp hồ sơ theo yêu cầu. Giữ nguyên tên thư mục và bổ sung tệp tương ứng khi tập hợp hồ sơ hoàn chỉnh. Không lưu bản sao tài liệu không có quyền phân phối.*

### Tài liệu kỹ thuật

| Tài liệu | Nội dung |
| :--- | :--- |
| [Mã nguồn ứng dụng](TutorConnect/) | Toàn bộ thành phần của hệ thống |
| [Đặc tả REST API](TutorConnect/API.md) | Endpoint và dữ liệu trao đổi |
| [Hướng dẫn chạy ứng dụng](TutorConnect/README.md) | Cài đặt, cấu hình và nghiệp vụ |
| [Cơ sở dữ liệu](TutorConnect/database/schema.sql) | Cấu trúc MySQL |
| [Dữ liệu khởi tạo](TutorConnect/database/seed.sql) | Các dữ liệu phục vụ cài đặt mới |

## 08 · Kiểm thử và tái lập nghiên cứu

Tại thư mục `TutorConnect/`, với Node.js 22 trở lên và mã nguồn đã đồng bộ đủ:

```powershell
npm --prefix backend ci
npm --prefix backend test
```

```powershell
npm --prefix frontend ci
npm --prefix frontend run build
```

Chạy lại thực nghiệm trên dữ liệu giả lập với seed cố định:

```powershell
node research/evaluate.mjs research/results 20261227
```

Các tệp kết quả được sinh trong `research/results/`; không cần kết nối cơ sở dữ liệu đang chạy. Kiểm thử tích hợp có thay đổi dữ liệu phải dùng môi trường riêng, không chạy trên dữ liệu học tập hiện có.

## 09 · Giới hạn và hướng phát triển

- Kiểm chứng chất lượng gợi ý và trải nghiệm với người dùng thực tế trên dữ liệu được đồng ý sử dụng.
- Hoàn thiện triển khai HTTPS, sao lưu/phục hồi, giám sát và kiểm thử trên môi trường máy chủ.
- Tích hợp cổng thanh toán thật sau khi có tài khoản, cấu hình và quy trình đối soát phù hợp.
- Tối ưu chất lượng tìm kiếm tiếng Việt và khả năng xử lý lượng dữ liệu lớn.

---

<div align="center">

**LearnBridge — Kết nối đúng gia sư, mở rộng cơ hội học tập.**

Đồ án chuyên ngành Công nghệ thông tin · Đại học Trà Vinh · 2026

Được thực hiện bởi **Nguyễn Bùi Thiếu Gia**

[↑ Về đầu trang](#learnbridge)

</div>
