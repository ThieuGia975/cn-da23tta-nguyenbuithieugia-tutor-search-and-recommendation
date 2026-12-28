import { one, rows, write } from './db.js';
// Dữ liệu minh họa cho các tính năng v3 (chỉ chạy khi DEMO_SEED_V3=true và các bảng mới còn trống). Ảnh minh chứng là ảnh giả, không phải giấy tờ thật.
const ID_IMG =
  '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';
const DEGREE_IMG =
  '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ktP21N9MeT65Sj1zQG6qfZtWbo/HE516H12f7tm2/7SOzYvXl7w3e8WyBevufXZ86ph7ive37pSzdd2uEEIkEsbecdEL0xaGEBKJRDJ/0Yxo8nZKJZWGqHh6qTsPIYT0TzLl0IHDjU5uUPptWaqnkf/5EolmRH977yvlR2KRSCS3R+tkx2Pl8eSD8iOxRCKROk4k8r++exo1bnjowGGfYHCL4/g6dODwlzu+6pDfesemo3cnilbt6NynXaUV7rAfH73J+9Fra4aP75dc0g66rEc8/l1wP5y/esSE/pkNMkIIPYd2Tj4IIRR/VnLGOe1CCF36tCteX1LTIjo1RE3SP8mUret2tcptFkLYsmZn90G5IYT88/KStd28emf+eXkhhK792g+9+uzvuQ+zYluPwXkhhB6D8zat3N6qQ3byewiwgj5etziSi8SXfr2o19DOyTu5IYSy0vKD+w+1bJ+d2rho1fZYeTwZ3OUL17dsn33zrHEH9n7zyVvr47HvlpkrF32ec3rTnzw69puvDh/c/+3Lj7yb/PnLM98bfcuQZATnzFhU7flUHKIm3QflpnmSKcsXbujSt/2WtbteeXzxVXdeNKjgrM1rdpaXxUIIr8x6f/QtQwaM6h6PJebMeKf2y/X6kx+MuW3ogFH5Rw6XvTj97QF/l7984XqfYPgBi9w9Ymaddrh/wZTkg3sufszlS+sSR8JVdw178YGF6fy5Mv3vtjG3Xfj8r95yeeHEV+9sZrp2x1siEZ775ZvH9pix8rg6ww+e/+oNINAACDSAQAMg0AACDYBAAyDQAAINgEADCDQAAg2AQAMINAACDSDQAAg0gEADINAACDSAQAMg0AACDYBAAyDQAAINgEADCDQAAg0g0AAINAACDSDQAAg0gEADINAACDSAQAMg0AACDYBAAwi0SwAg0AAINIBAAyDQAAINgEADINAAAg2AQAMINAACDYBAAwg0AAININAACDSAQAMg0AAINIBAAyDQAAINgEADINAAAg2AQAMINAACDSDQAAg0AAININAACDSAQAMg0AAINIBAAyDQAAINgEADCDQAAg2AQAMINAACDSDQAAg0AAININAACDSAQAMg0AAINIBAAyDQAAINgEADCDQAAg2AQAMINAACDSDQAAg0AAININAACDSAQAMg0AACDYBAAyDQAAINgEADCDQAAg2AQAMINAACDSDQAAg0gEADINAACDSAQAMg0AACDYBAAyDQAAINgEADCDQAAg2AQAMINAACDSDQABxHmfXe8/4FU1w+ACtoAIEG4MQQuXvETFcBwAoaAIEGEGgABBpAoAEQaAAEGkCgARBoAIEGQKABEGgAgQZAoAEEGoDj578Byc9HZ2vd9I0AAAAASUVORK5CYII=';
export async function seedDemoV3() {
  if (process.env.DEMO_SEED_V3 !== 'true') return;
  const demo = await one("SELECT UserID id FROM users WHERE Email='lananh@giasu.local'");
  if (!demo) return;
  if (
    Number((await one('SELECT COUNT(*) n FROM tutor_media'))?.n) ||
    Number((await one('SELECT COUNT(*) n FROM lesson_logs'))?.n)
  )
    return;
  const toan = await one("SELECT SubjectID id FROM subjects WHERE SubjectName LIKE 'To%' LIMIT 1");
  const done = await rows(
    "SELECT RequestID id FROM tutor_requests WHERE Status='completed' ORDER BY RequestID LIMIT 3",
  );
  const logs = [
    [
      'Hệ phương trình bậc nhất hai ẩn',
      'Cần luyện giải hệ phương trình bằng phương pháp cộng đại số',
      'Giải đúng 8/10 bài hệ phương trình',
      '10 bài hệ phương trình trang 45',
      'assigned',
    ],
    [
      'Căn bậc hai và hằng đẳng thức',
      'Chưa quen rút gọn biểu thức chứa căn',
      'Rút gọn thành thạo 5 dạng căn cơ bản',
      'Bài tập rút gọn căn thức',
      'done',
    ],
    ['Ôn tập chương Hàm số bậc nhất', 'Vẽ đồ thị còn chậm', 'Vẽ đồ thị trong 3 phút', '', 'none'],
  ];
  for (const [i, r] of done.entries()) {
    const l = logs[i];
    await write(
      'INSERT INTO lesson_logs (RequestID,Covered,Improve,NextGoal,HomeworkTitle,HomeworkStatus) VALUES (?,?,?,?,?,?)',
      [r.id, l[0], l[1], l[2], l[3], l[4]],
    );
  }
  const t1 = await one(
      "SELECT TutorID id FROM tutors WHERE Status='approved' ORDER BY TutorID LIMIT 1",
    ),
    t2 = await one(
      "SELECT TutorID id FROM tutors WHERE Status='approved' ORDER BY TutorID LIMIT 1 OFFSET 1",
    );
  if (t1) {
    const v = (
      await write(
        "INSERT INTO tutor_media (TutorID,Kind,Title,Description,SubjectID,Url,Status,ReviewedAt) VALUES (?,'video','Giới thiệu phương pháp dạy Toán','Video ngắn giới thiệu cách mình hệ thống hóa kiến thức Toán THCS.',?,'https://www.youtube.com/watch?v=aqz-KE-bpKQ','approved',CURRENT_TIMESTAMP)",
        [t1.id, toan?.id ?? null],
      )
    ).insertId;
    void v;
    const c = (
      await write(
        "INSERT INTO tutor_media (TutorID,Kind,Title,Description,SubjectID,Status,ReviewedAt) VALUES (?,'course','Học thử Toán 9: Hệ phương trình (miễn phí)','3 bài học thử trước khi đăng ký lớp chính thức.',?,'approved',CURRENT_TIMESTAMP)",
        [t1.id, toan?.id ?? null],
      )
    ).insertId;
    for (const [n, t] of [
      'Bài 1: Khái niệm hệ phương trình',
      'Bài 2: Phương pháp thế',
      'Bài 3: Phương pháp cộng đại số',
    ].entries())
      await write('INSERT INTO media_lessons (MediaID,SortOrder,Title,Url) VALUES (?,?,?,?)', [
        c,
        n,
        t,
        'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      ]);
  }
  if (t2)
    await write(
      "INSERT INTO tutor_media (TutorID,Kind,Title,Description,SubjectID,Url,Status) VALUES (?,'video','Buổi dạy mẫu Tiếng Anh giao tiếp','Chờ quản trị viên duyệt.',NULL,'https://youtu.be/aqz-KE-bpKQ','pending')",
      [t2.id],
    );
  const pend = await one(
    "SELECT TutorID id FROM tutors WHERE Status='pending' ORDER BY TutorID LIMIT 1",
  );
  if (pend) {
    for (const [kind, title, issuer, img] of [
      ['id_card', 'CCCD (ảnh minh họa)', '', ID_IMG],
      ['degree', 'Bằng Cử nhân (ảnh minh họa)', 'Đại học Sư phạm', DEGREE_IMG],
    ] as const) {
      const buf = Buffer.from(img, 'base64');
      await write(
        'INSERT INTO tutor_documents (TutorID,Kind,Title,Issuer,Mime,Payload,Sha256) VALUES (?,?,?,?,?,?,SHA2(?,256))',
        [pend.id, kind, title, issuer, 'image/png', buf, buf],
      );
    }
    await write('UPDATE tutors SET SubmittedAt=CURRENT_TIMESTAMP WHERE TutorID=?', [pend.id]);
  }
  const rv = await one('SELECT ReviewID id,TutorID tutorId FROM reviews ORDER BY ReviewID LIMIT 1');
  const rep = rv && (await one('SELECT t.UserID id FROM tutors t WHERE t.TutorID=?', [rv.tutorId]));
  if (rv && rep)
    await write(
      "INSERT IGNORE INTO review_reports (ReviewID,ReporterID,Reason,Detail) VALUES (?,?,'other','Nhận xét chưa đúng với nội dung buổi học (dữ liệu minh họa).')",
      [rv.id, rep.id],
    );
  const t = await one("SELECT UserID id FROM users WHERE Email='triet@giasu.local'");
  if (t) {
    await write(
      'INSERT IGNORE INTO conversations (StudentUserID,TutorUserID,LastMessageAt) VALUES (?,?,CURRENT_TIMESTAMP)',
      [demo.id, t.id],
    );
    const c = await one(
      'SELECT ConvID id FROM conversations WHERE StudentUserID=? AND TutorUserID=?',
      [demo.id, t.id],
    );
    if (c) {
      await write('INSERT INTO direct_messages (ConvID,SenderID,Body) VALUES (?,?,?)', [
        c.id,
        demo.id,
        'Thầy ơi, em muốn học Toán 9 tối thứ Ba, thầy còn lịch không ạ?',
      ]);
      await write('INSERT INTO direct_messages (ConvID,SenderID,Body) VALUES (?,?,?)', [
        c.id,
        t.id,
        'Chào em, thầy còn lịch tối thứ Ba. Em đặt buổi học thử trên hồ sơ của thầy nhé.',
      ]);
    }
  }
}
