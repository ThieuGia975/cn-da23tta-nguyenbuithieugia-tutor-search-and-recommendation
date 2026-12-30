# API LearnBridge (tương thích TutorConnect)
All paths below are relative to /api. JSON direct response, errors {error:string}; session via same-origin HttpOnly cookie. Use application/json for POST/PATCH/PUT/DELETE with bodies.
- GET /me => user object {id,name,email,role} or null. POST /login/:portal {email,password} (portal: student, tutor hoặc admin; /login tương thích cho student), POST /register {name,email,password,role:'student'|'tutor'} => user. POST /logout => {ok:true}.
- GET /meta => {subjects:[{id,name}],grades:[{id,name}],cities:string[]}.
- GET /tutors?q=&subjectId=&gradeId=&city=&mode=&minPrice=&maxPrice=&minExperience=&minRating=&sort= (sort: rating,price_asc,price_desc,experience) &page= => {items:Tutor[],total,page,pages}. All Tutor DTO fields: {id,name,headline,bio,city,district,mode,price,rating,reviews,experience,education,subjectIds:number[],gradeIds:number[],subjects:string[],grades:string[],approved:boolean,availability:[{day:number,slot:'morning'|'afternoon'|'evening'}],favorite:boolean,goals:string[]}. GET /tutors/:id => Tutor plus {reviewItems:[{id,name,rating,comment,createdAt}]}. Days 2=Mon ... 8=Sun. Defaults optional/empty.
- POST /recommend {subjectIds?:number[],gradeId?:number,city?:string,mode?:string,budget?:number,availability?:[{day,slot}],goal?:string} => {items:(Tutor & {score:number,reasons:string[]})[],strategy:string}. Score 0–100. GET /bookings/slots?tutorId=&date=YYYY-MM-DD => {slots:string[]} HH:mm local VN, unavailable omitted.
- POST /assistant {message:string} => {answer:string,criteria:object,items:scored Tutor[],strategy:string}; guided conversational assistant, no external AI key.
- GET /profile => {name,email,phone,city,district,mode,subjectIds,gradeIds,gradeId,budget,goal,goals,headline,bio,education,price,experience,availability,status}. PATCH /profile accepts same editable fields except email/status; user role determines fields, typical full form. Returns updated object.
- GET /favorites => Tutor[]. PUT /favorites/:id => {favorite:true}; DELETE => {favorite:false}.
- POST /bookings {tutorId,subjectId,gradeId?,mode:'online'|'offline',date:'YYYY-MM-DD',time:'HH:mm',message?} => Booking. GET /bookings => Booking[]. PATCH /bookings/:id {action:'accept'|'reject'|'cancel'|'complete'} => Booking. Booking={id,tutorId,studentId,tutorName,studentName,subjectId,subjectName,gradeId,status,mode,date,time,message,createdAt,hasReview}. POST /bookings/:id/review {rating:1..5,comment} => {ok:true}.
- GET /bookings/:id/messages => [{id,senderId,senderName,text,createdAt}]; POST same {text} => created message. GET /notifications => [{id,text,bookingId,read,createdAt}]; PATCH /notifications/:id {read:true} => {ok:true}; PATCH /notifications/read-all => {ok:true}.
- GET /dashboard => {counts:Record<string,number>,bookings:Booking[],monthStats:[{label,count}],pendingTutors:number}; counts include pending,accepted,completed,cancelled,rejected,favorites,students,tutors,users,reviews,approved. Admin gets total counts; other roles own.
- GET /admin/users => [{id,name,email,role,active}]; PATCH /admin/users/:id {active:boolean}; GET /admin/tutors => [{id,name,email,headline,status}]; PATCH /admin/tutors/:id {status:'approved'|'pending'|'rejected'}; GET /admin/bookings => Booking[]; GET /admin/reviews => [{id,name,tutorName,rating,comment,visible,createdAt}]; PATCH /admin/reviews/:id {visible:boolean}.
- GET /admin/subjects or /admin/grades => [{id,name}]; POST same {name}; PATCH /admin/subjects/:id or /admin/grades/:id {name}; DELETE same. Mutation result {ok:true}. GET /health => {ok:true}.
- GET /profile includes avatar:string|null. POST /profile/avatar {dataUrl} accepts JPEG/PNG/WebP ≤ 512 KiB; DELETE /profile/avatar removes it. GET /profile/avatar serves your private preview; GET /avatars/:id serves approved public tutor photos, where id is the user id. Tutor DTO may include avatar.
- GET /home-stats => {students,reviews,reviewItems:[{id,name,tutorId,tutorName,rating,comment}]}; only published reviews from visible tutor profiles.
- GET /calendar/notes?month=YYYY-MM => Note[]; POST /calendar/notes, PATCH /calendar/notes/:id => Note; DELETE => {ok:true}. Note {id,title,date,startTime,endTime,description,color}. Times null for full day, 24h Asia/Ho_Chi_Minh otherwise. Private to the signed-in student or tutor; never touches booked lesson availability.
- GET /bookings/:id/payment => {mode,amount,currency,status,canPay,reference?,checkoutUrl?}; POST same creates/reuses a trial checkout. POST /bookings/:id/payment/demo {result:'paid'|'failed',reference} only in demo mode. GET /payments for own trial history (admins may see all). VNPAY Sandbox: GET /payments/vnpay/ipn verifies/updates server state, GET /payments/vnpay/return does not confirm payment.

## v3.0 – Endpoint mới
| Phương thức & đường dẫn | Vai trò | Mô tả |
|---|---|---|
| `POST /api/recommend` | công khai | Thêm `must: ["subject","grade","mode","city","budget","availability"]`. Trả `must`, `priority`, `excluded`, `relaxations`, `note`; mỗi gia sư có `summary`, `matched`, `missed`. |
| `POST /api/recommend/compare-budget` | công khai | `{criteria,budgetA,budgetB}` → danh sách hai mức + `added/removed/moved` kèm lý do |
| `POST /api/chatbot` | công khai | `{message,criteria?,history?}` → `answer`, `items?`, `links?`, `relaxations?`, `source` |
| `GET /api/bookings/slots` | công khai | Thêm `states[{time,state:free\|held\|booked\|busy}]` |
| `GET/POST/PATCH/DELETE /api/calendar/notes` | học sinh, gia sư | Thêm `busy:boolean` |
| `GET /api/journal`, `GET\|PUT /api/bookings/:id/journal`, `PATCH /api/bookings/:id/journal/homework` | học sinh, gia sư (đúng lớp) | Nhật ký học tập |
| `POST /api/reviews/:id/report` | học sinh, gia sư | Báo cáo đánh giá |
| `GET /api/admin/reports`, `PATCH /api/admin/reports/:id`, `PATCH /api/admin/reviews/:id {visible,reason}` | admin | Xử lý báo cáo; ẩn đánh giá bắt buộc lý do |
| `GET /api/tutor/verification`, `POST /api/tutor/submit-review`, `GET\|POST\|DELETE /api/tutor/documents`, `GET /api/documents/:id/file` | gia sư (chủ), admin (ảnh) | Minh chứng và gửi duyệt |
| `GET /api/admin/tutors/:id/review`, `PATCH /api/admin/tutors/:id {status,note,override}`, `PATCH /api/admin/documents/:id` | admin | Duyệt hồ sơ có căn cứ |
| `GET\|POST\|PUT\|DELETE /api/tutor/media`, `GET /api/tutors/:id/media`, `GET /api/library`, `GET /api/admin/media`, `PATCH /api/admin/media/:id` | gia sư, công khai, admin | Video/khóa học thử |
| `GET /api/conversations`, `POST /api/conversations`, `GET /api/conversations/:id`, `POST /api/conversations/:id/messages` | học sinh, gia sư | Tin nhắn trực tiếp |
| `GET /api/admin/analytics` | admin | Thống kê dashboard |
| `/api/google/*`, `POST /api/bookings/:id/meet`, `GET /api/bookings/:id/documents` | học sinh, gia sư | Tích hợp Google (xem docs/GOOGLE-TICH-HOP.md) |

### TutorConnect v3.4: hội thoại tìm gia sư và cá nhân hóa

- `POST /api/chatbot` nhận `message` (1–500 ký tự) và `criteria` có cấu trúc từ câu trước (tùy chọn). Khi tìm kiếm, `items` chỉ chứa kết quả khớp, `alternatives` chứa các nhóm lựa chọn gần đúng và mỗi hồ sơ có `matched`/`missed`. Không gửi nội dung chat vào URL. Giao diện nổi và trang trợ lý đều dùng endpoint này. `POST /api/assistant` cũ vẫn giữ để tương thích công cụ và kiểm thử đã có.
- `GET /api/preferences/recommendations`: trạng thái của tài khoản học sinh/phụ huynh đang đăng nhập.
- `PUT /api/preferences/recommendations`: lưu `{ "focus": "none" | "ielts", "historyEnabled": boolean }`. Khi tắt lịch sử, xóa lượt xem cá nhân.
- `DELETE /api/preferences/recommendations/views`: xóa lượt xem của chính tài khoản, không xóa mục yêu thích.
- `POST /api/recommend`: nhận thêm `discoverInterests: true` với bộ tiêu chí trống để mở danh sách tương tự riêng. `contextReasons` giải thích ảnh hưởng mục tiêu và hành vi; `score` vẫn là điểm tiêu chí, không phải xác suất.

### TutorConnect v3.5: số liệu dashboard

- `GET /api/admin/dashboard-insights`: tổng hợp 8 tuần (thứ Hai đến Chủ nhật) theo giờ Việt Nam, gồm `weeks[{start,end,requests,completed,newStudents,newTutors,paidVnd}]`, `regions[{city,count}]` cho gia sư đang hoạt động và đã duyệt, và `totalRatings` cho đánh giá hiển thị. Chỉ quản trị cấp cao có quyền đọc.
- `GET /api/admin/analytics` giữ cấu trúc, bổ sung phân loại giữ chỗ hết hạn vào số đã hủy. `GET /api/dashboard` dùng hàng tháng và trạng thái của đúng người dùng đăng nhập. Biểu đồ dùng các bản ghi hiện có, dữ liệu trống hiển thị 0.

## Học liệu theo lớp và bài kiểm tra (v3.6)

Xem trạng thái, quyền và ví dụ tại [Học liệu và bài kiểm tra theo lớp](docs/NGHIEP-VU.md#quy-tắc-cần-lưu-ý). Nhóm học liệu riêng không được trả qua các API thư viện hoặc hồ sơ công khai; endpoint mở đề kiểm tra quyền khi mở link thay vì tin vào dữ liệu giao diện.

## Học phí từng môn (v3.7)

PATCH /api/profile của gia sư nhận danh sách subjectRates chứa subjectId và rate (null để dùng phí mặc định). Các API hồ sơ công khai, tìm và gợi ý trả subjectRates theo giá hiệu lực và priceScope để phân biệt phí môn đã chọn với giá tham chiếu. POST /api/bookings nhận expectedPrice tùy chọn để phát hiện báo giá cũ; lessonPrice trong dữ liệu yêu cầu là mức đã chốt. Xem [quy tắc học phí](docs/NGHIEP-VU.md#quy-tắc-cần-lưu-ý).

## v3.9.3: Kiểm duyệt tài khoản
| API | Ý nghĩa |
| --- | --- |
| `POST /api/tutors/:id/report` | Báo cáo hồ sơ công khai, dữ liệu `{ reason, detail }`; không tự báo cáo. |
| `POST /api/conversations/:id/report`, `POST /api/bookings/:id/report` | Báo cáo người dùng trong hội thoại/lịch, tùy chọn `messageId` để chỉ định tin của đối phương. |
| `GET /api/admin/trust?status=reviewing` | Hàng chờ theo trạng thái; chỉ người có quyền An toàn hoặc cấp cao. |
| `GET /api/admin/trust/summary` | Tổng báo cáo đang mở và khiếu nại đang chờ. |
| `PATCH /api/admin/trust/:id` | `{ status, note, action?, days?, publicReason? }`. Biện pháp do quản trị viên quyết định. |
| `POST /api/login/:portal` | Sau khi xác thực mật khẩu, trả 423 và `discipline` nếu đang có quyết định khóa. Không phát cookie xác thực. |
| `POST /api/trust/appeals` | `{ email, password, reportId, text }`; kiểm tra quyền sở hữu và thời hạn. |
| `GET /api/admin/trust/appeals`, `PATCH /api/admin/trust/appeals/:id` | Xem hàng chờ khiếu nại, xử lý `{status: accepted\|rejected, note}`. |

Giá trị trạng thái báo cáo: `pending`, `reviewing`, `resolved`, `dismissed`. Biện pháp: `none`, `warn`, `suspend`, `ban`. Phiên bị thu hồi không sử dụng lại được sau khi mở khóa.

### Quản trị viên theo phạm vi

| Phương thức | Endpoint | Kết quả |
| --- | --- | --- |
| GET | `/api/privacy/admin/roles` | Danh sách quản trị viên: mã, tên, email, phạm vi, trạng thái. |
| POST | `/api/privacy/admin/roles` | Tạo quản trị viên chuyên trách với `name`, `email`, `password`, `scope`. |
| PUT | `/api/privacy/admin/roles/:id` | Đổi phạm vi của quản trị viên chuyên trách đang hoạt động: `scope`, `expectedScope`, `reason`, `confirm: true`. |
| PATCH | `/api/privacy/admin/roles/:id/status` | Tạm ngưng hoặc khôi phục: `active`, `expectedActive`, `reason`, `confirm: true`. |
| GET | `/api/privacy/admin/roles/audit` | Tối đa 100 thay đổi phân quyền gần nhất từ nhật ký quản trị. |

Toàn bộ chức năng trên yêu cầu quyền cấp cao. Có bốn phạm vi chuyên trách: `vetting`, `safety`, `finance`, `privacy`. Không tạo, gán, sửa hoặc tạm ngưng tài khoản cấp cao tại màn hình này. Đổi quyền và trạng thái làm phiên đăng nhập cũ mất hiệu lực. Yêu cầu chỉnh sửa trái với quyền/trạng thái lúc mở biểu mẫu bị từ chối để tránh ghi đè thay đổi của người khác. Không xóa tài khoản.

### Khóa học và nhóm học (v4.0)
- `GET /api/courses`, `GET /api/courses/:id`: danh mục và giáo trình. Nội dung/link bài riêng chỉ trả cho gia sư sở hữu hoặc học sinh đã đăng ký.
- `/api/tutor/courses`: tạo, sửa nháp và gửi duyệt. `/api/admin/courses`: duyệt bởi quản trị cấp cao/Duyệt nội dung. `/api/courses/enrollments/mine`: danh sách ghi danh của học sinh.
- `POST /api/courses/:id/enroll`: ghi danh miễn phí. `POST /api/courses/:id/checkout`: tạo lệnh thử (`method: demo | transfer-demo`). `POST /api/courses/:id/checkout/confirm-demo`: chỉ ghi danh khi lệnh hợp lệ của người đó; chuyển thử phải trùng mã, tham chiếu và số tiền. `POST /api/courses/:id/checkout/cancel`: hủy lệnh chưa hoàn tất.
- `/api/study-groups`: gia sư tạo nhóm môn/khóa học, mời tài khoản; học sinh trả lời lời mời. Nhóm khóa học xác thực ghi danh riêng trước khi cho tham gia.
- `GET /api/study-groups/:id/live`: SSE gửi tín hiệu cập nhật, không gửi nội dung chat; API đọc nhóm kiểm tra lại quyền. Gia sư đăng tài liệu qua link HTTPS và giao yêu cầu có thể có hạn nộp.
- `/api/admin/study-groups/reports`: quản trị cấp cao/An toàn đọc duy nhất nội dung được báo cáo, có quyết định và nhật ký; không duyệt toàn bộ hội thoại.
- Thanh toán buổi học mô phỏng theo mã: [tài liệu chuyển khoản mô phỏng](docs/CHUYEN-KHOAN-MO-PHONG.md).

## v4.2 – Cổng đăng nhập, trạng thái thanh toán và thu hồi
- Cổng API tách vai trò: `POST /api/login/student`, `/api/login/tutor`, `/admin-api/login/admin`. Sai vai trò sau khi xác thực mật khẩu không cấp phiên. Không có đăng ký admin công khai.
- `GET /api/auth/social/providers`, `POST /api/auth/social/start`, callback riêng theo Google/Facebook và `GET /api/auth/social/connections`. Xem [cấu hình và phạm vi](docs/DANG-NHAP-XA-HOI.md).
- Phản hồi học phí có `blockedReason` khi không thể tạo thanh toán, không mở quyền tạo giao dịch cho gia sư, người không tham gia, hoặc lịch đã đóng.
- `POST /api/conversations/:id/messages/:messageId/recall`, `POST /api/bookings/:id/messages/:messageId/recall`, và đường dẫn tương ứng `/attachments/:fileId/recall`; `POST /api/study-groups/:id/entries/:entryId/recall` cho tin nhắn nhóm. Kết quả `{ok:true}`. Sau khi thu hồi, đọc lịch sử chỉ nhận trạng thái và không nhận nội dung gốc.


## v4.3: Chuyển khoản thử chờ gia sư xác nhận

Chỉ dùng trong PAYMENT_MODE=demo; không xác minh với ngân hàng.

- Buổi học: POST /api/bookings/:id/payment với {"method":"tutor-transfer-demo"}. Học viên đứng tên báo đã chuyển qua POST /api/bookings/:id/payment/tutor-transfer-demo (action: "report", reference, accountCode, amount) hoặc hủy phiếu chưa gửi (action: "cancel", reference).
- Gia sư của đúng buổi học: POST /api/bookings/:id/payment/tutor-transfer-demo/review. Nội dung {action: "received", reference} hoặc {action: "not-received", reference, reason}. Lý do hợp lệ: not-found, wrong-amount, wrong-reference. GET /api/payments trả thêm tutorReceipt khi dùng kênh này.
- Khóa học: POST /api/courses/:id/checkout với {"method":"tutor-transfer-demo"}; gửi {reference, amount, accountCode} tới POST /api/courses/:id/checkout/report-transfer. Gia sư xem phiếu thuộc khóa của mình tại GET /api/tutor/course-transfers và dùng cùng nội dung quyết định tại POST /api/tutor/courses/:id/checkout/review-transfer. Mở giáo trình và ghi nhận thanh toán trong cùng giao dịch cơ sở dữ liệu.


## v4.4: Tùy chọn lọc cộng tác

GET /api/preferences/recommendations trả collaborativeEnabled. PUT cùng đường dẫn nhận thêm collaborativeEnabled (boolean tùy chọn); bật yêu cầu historyEnabled=true. Không gửi trường này vẫn giữ thiết lập hiện tại, trừ trường hợp tắt historyEnabled (ngừng đóng góp). Tắt tùy chọn không xóa yêu thích.

POST /api/recommend trả personalization.collaborativeStatus: off, need-anchor, insufficient, applied hoặc unavailable. applied nghĩa là có hồ sơ trong tập xếp hạng nhận tín hiệu. Mục được hỗ trợ có lý do tổng quát trong contextReasons. Không trả điểm cộng chi tiết, dữ liệu người hỗ trợ hay cặp tương tác. Các tiêu chí bắt buộc áp dụng trước khi tính điểm.

## Tải tệp học liệu v4.5

- POST `/api/tutor/media-upload`, PUT `/api/tutor/media-upload/:id`: tutor, raw octet-stream, giới hạn 25 MiB tệp + metadata, ảnh tối đa 5 MiB. Cấu trúc byte và quy trình xem [docs/TAI-TEP-HOC-LIEU.md](docs/TAI-TEP-HOC-LIEU.md).
- GET/HEAD `/api/media/:id/file?childId=...`: kiểm tra quyền của từng request, kể cả Range. Trả 404 khi thiếu quyền/tệp; 206 cho range hợp lệ, 416 cho range không hợp lệ. Chỉ metadata MIME và kích thước được trả từ API danh sách; không trả khóa lưu trữ.
- PUT JSON `/api/tutor/media/:id` với `keepUpload:true` giữ tệp hiện tại và gửi duyệt lại. Kind mới `image`; Kind `video` hỗ trợ tệp hoặc link.

## Namespace quản trị v4.6

Các endpoint /api/admin/… trong các bảng trước nay gọi /admin-api/admin/… từ phiên quản trị. Tương tự /admin-api/privacy/admin/…, /admin-api/documents/:id/file, /admin-api/media/:id/file, /admin-api/ledger/…, /admin-api/me, /admin-api/logout. User vẫn dùng /api. POST /api/login/admin bị từ chối 403. Xem docs/KIEM-THU-BAO-MAT.md.

## v4.7 – tài khoản và xác thực hai bước

Đường dẫn dưới /api dành cho học viên/gia sư, /admin-api dành cho admin. Các thao tác tài khoản chỉ tác động đến chính chủ đã đăng nhập.
- GET /account/security, PATCH /account/profile; GET/POST/DELETE /account/avatar.
- POST /account/password: password, newPassword, code (nếu đã bật MFA).
- POST /account/mfa/setup: password; tạo QR/khóa tạm 10 phút. POST /account/mfa/enable: password, activationCode. POST /account/mfa/disable hoặc /account/mfa/recovery: password, code. Admin public không được disable.
- POST /login/:portal có thể trả mfaRequired:true thay cho User. GET /auth/mfa/pending, POST /auth/mfa/verify (code), POST /auth/mfa/cancel. Cookie thử thách riêng, chưa có phiên.
- POST /account/sessions/revoke: password, code nếu có.
- POST /account/email/request (email, password, code nếu có); POST /account/email/confirm (token). Cần dịch vụ email.
- GET /auth/password/status, POST /auth/password/request (email, role), POST /auth/password/reset (role, token, newPassword, code nếu có). Chỉ student/tutor có email xác minh; admin không dùng khôi phục qua email.

AUTH_MODE=local (default) cho phép giữ thông tin đăng nhập cũ và bật MFA tùy chọn. AUTH_MODE=public yêu cầu admin đổi mật khẩu, MFA và cấu hình HTTPS/khóa riêng trước khi công khai.

## v4.8 – Tiến độ và kết quả học tập

Các endpoint dưới đây dùng namespace /api và kiểm tra cookie tài khoản student hoặc tutor. Admin không xem nội dung kết quả, mục tiêu.

- GET /api/learning-progress: lọc tùy chọn learner (student: self hoặc mã hồ sơ con; tutor: khóa người học trả trong learners), subjectId, from, to (YYYY-MM-DD, tối đa 366 ngày). bookingId mở đúng hồ sơ của một buổi đã xác nhận/hoàn thành từ thông báo và vẫn kiểm tra quyền. Trả learners, selected, subjects, range, metrics, days, sessions (tối đa 150 buổi trong bộ lọc), sessionCount, goals và courses (chỉ student, courses chỉ tài khoản chính).
- PUT /api/learning-progress/results/:id: chỉ tutor của RequestID đang completed; JSON {assessmentTitle: string, score: number|null (0–10), comprehension: integer|null (1–5), participation: integer|null (1–5), punctuality: "on_time"|"late"|null, feedback:string}. Có ít nhất một nội dung đánh giá; điểm cần tên bài. Cập nhật một bản duy nhất theo buổi, tạo thông báo chung cho người học. DELETE cùng đường dẫn xóa đánh giá.
- POST /api/learning-progress/goals: student, JSON {learner: "self"|mã hồ sơ con dạng chuỗi, title, unit, target: integer 1–10000, current: integer 0–target, deadline: "YYYY-MM-DD"|null, subjectId: integer|null}. PUT /api/learning-progress/goals/:id nhận các trường trên ngoại trừ learner (không chuyển mục tiêu sang hồ sơ khác); DELETE cùng đường dẫn. Chủ tài khoản mới được chỉnh/xóa. Hệ thống khóa truy cập nếu hồ sơ con bị thu hồi đồng ý.
- PUT /api/learning-progress/courses/:courseId/lessons/:lessonId: student, JSON {completed:boolean}. Kiểm tra đã đăng ký đúng khóa học và lessonId thuộc khóa đó; ghi/xóa dấu tự hoàn thành không lặp. GET /api/courses/:id trả completed của từng bài riêng cho tài khoản học sinh đã đăng ký; không trả dấu hoàn thành cho khách hoặc tài khoản khác.

Dữ liệu điểm, nhận xét, mục tiêu và tiến độ không có trong API gợi ý. Xem docs/TIEN-DO-KET-QUA-HOC-TAP.md để biết phạm vi và công thức.


## v4.9: chế độ xếp hạng và giải thích

`POST /api/recommend` nhận thêm `rankingMode`: `hybrid` (mặc định) hoặc `criteria`. Chế độ criteria vẫn dùng tiêu chí cung cấp hoặc hồ sơ nhu cầu đã lưu, ưu tiên mục tiêu thi đã chọn và điều kiện bắt buộc, nhưng bỏ lịch sử cá nhân, CF và phản hồi để so sánh; không thay đổi cài đặt quyền riêng tư. `discoverInterests: true` là thao tác riêng khám phá hồ sơ tương tự và dùng hybrid. Khách chưa đăng nhập không có tín hiệu riêng tư. Không cấp fitToken cho lượt so sánh criteria.

Phản hồi có `rankingMode`, `poolLimit` (300), `poolTruncated` (danh mục vượt giới hạn đã xét) và từng item có `rankExplanation` với `base`, `interest`, `historyWeight`, `historyBonus`, `collaborativeBonus`, `feedbackPenalty`, `adjusted`, `interestPriority`, `examTier`, `order`. Không trả về danh tính hoặc số cặp tương tác của học viên khác. Điểm adjusted không phải phần trăm. Hệ số lịch sử từ 0 tới 1 theo số hồ sơ làm mốc, không phải độ tin cậy thống kê. `POST /api/recommend/compare-budget` cũng nhận rankingMode để so sánh theo chế độ hiện tại (không áp dụng private fit feedback trong đối chiếu ngân sách, như trước).

Không có endpoint mới hoặc migration DB cho v4.9; các bảng kết quả học tập v4.8 vẫn được tạo tự động nếu thiếu.

## v4.9.2 – Bài tập theo môn và nộp tệp
- GET `/api/homework?subjectId=&learner=&status=&bookingId=&page=`: student/tutor, tham số tùy chọn; learner là khóa trả trong learners, status một trong assigned/submitted/done/redo/overdue/late. Trả entries (20/trang), subjects, learners, summary trong phạm vi môn/người học/booking, total/page/pages/today. Lọc quyền trước lọc môn.
- PUT `/api/bookings/:id/homework/assignment`: tutor đúng buổi học, chưa có lần nộp; body octet-stream (4 byte big-endian độ dài JSON + UTF-8 JSON {name} + tệp). DELETE cùng đường dẫn gỡ đề khi chưa nộp.
- POST `/api/bookings/:id/homework/submission`: student đúng buổi; envelope như trên với {name,note}, hoặc JSON {note} để nộp chữ. Chỉ khi assigned/redo hoặc submitted cũ chưa có lần nộp. 10 MiB/tệp, ảnh tối đa 5 MiB.
- PUT `/api/bookings/:id/homework/review`: tutor, JSON {status:"done"|"redo",attempt:number,score:number|null,feedback:string}. Chỉ bài submitted và đúng attempt; 409 nếu đã chuyển trạng thái. Score từ 0 đến 10, nhận xét bắt buộc khi redo hoặc khi không có điểm.
- GET `/api/bookings/:id/homework/file/:kind`: kind assignment/submission, chỉ thành viên đúng buổi có quyền; tải dạng attachment, không cache. Không trả khóa lưu.
- GET nhật ký và danh sách trả homework {assignment,submission,note,submittedAt,attempt,late,score,feedback,reviewedAt}. GET tiến độ bổ sung homeworkScored/homeworkAverage và metadata điểm bài tập tại từng buổi, không nhập chung vào trung bình điểm buổi học.
- PATCH journal/homework cũ còn tương thích trạng thái chỉ đánh dấu, nhưng không thay thế luồng nộp/chấm mới đối với bài đã có tệp/lần nộp/nhận xét; dùng các API mới.
