import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const E = process.env;
const schema = 'tutorconnect_demo100';
if (E.DB_NAME !== schema || E.TC_DEMO100 !== 'yes' || E.PAYMENT_MODE !== 'demo') {
  console.error(
    'Tu choi: chi nap vao schema tutorconnect_demo100 cua bo demo rieng, voi PAYMENT_MODE=demo.',
  );
  process.exit(2);
}
const root = process.cwd();
const require = createRequire(resolve(root, 'package.json'));
const mysql = require('mysql2/promise');
const sharp = require('sharp');
const { hash } = require('@node-rs/argon2');
const { putPrivate, deletePrivate } = await import(
  pathToFileURL(resolve(root, 'dist/private-objects.js')).href
);
const cx = await mysql.createConnection({
  host: E.DB_HOST,
  port: Number(E.DB_PORT || 3306),
  user: E.DB_USER,
  password: E.DB_PASSWORD,
  database: E.DB_NAME,
  charset: 'utf8mb4',
  timezone: '+07:00',
});
const marker = 'admin@tc100.test';
const counts = {};
const objects = [];
let done = false;
const rows = async (sql, args = []) => (await cx.query(sql, args))[0];
const add = async (t, record) => {
  const cols = Object.keys(record)
    .map((c) => '\x60' + c + '\x60')
    .join(',');
  const r = await rows(
    'INSERT INTO ' +
      t +
      ' (' +
      cols +
      ') VALUES (' +
      Object.keys(record)
        .map(() => '?')
        .join(',') +
      ')',
    Object.values(record),
  );
  counts[t] = (counts[t] || 0) + r.affectedRows;
  return r.insertId;
};
const timeslot = '19:00:00';
const localNow = Date.now() + 7 * 3600000;
const date = (d) => new Date(localNow + d * 86400000).toISOString().slice(0, 10);
const stamp = (d, t = '09:00:00') => date(d) + ' ' + t;
const utc = (d, t = '09:00:00') =>
  new Date(Date.parse(date(d) + 'T' + t + '+07:00')).toISOString().slice(0, 19).replace('T', ' ');
const plusMinutes = (mins) =>
  new Date(Date.now() + mins * 60000).toISOString().slice(0, 19).replace('T', ' ');
const day = (d) => new Date(date(d) + 'T12:00:00Z').getUTCDay() || 7;
const slotDay = (d) => day(d) + 1;
const pick = (xs, i) => xs[((i % xs.length) + xs.length) % xs.length];
const pad = (i) => String(i + 1).padStart(3, '0');
const email = (role, i) => role + pad(i) + '@tc100.test';
const surnames = [
  'Nguyễn',
  'Trần',
  'Lê',
  'Phạm',
  'Võ',
  'Đặng',
  'Bùi',
  'Huỳnh',
  'Ngô',
  'Phan',
  'Trương',
  'Lý',
  'Đỗ',
  'Vũ',
  'Mai',
  'Tạ',
  'Cao',
  'Đinh',
  'Đoàn',
  'Hồ',
];
const women = [
  'Ngọc Mai',
  'Thảo Nguyên',
  'Phương Linh',
  'Hà My',
  'Thanh Thảo',
  'Quỳnh Như',
  'Bảo Trân',
  'Khánh Vy',
  'Thu Hương',
  'Như Ý',
  'Nhật Hạ',
  'Yến Nhi',
  'Minh Anh',
  'Thúy Diễm',
  'Thiên An',
  'Kim Oanh',
  'Tú Uyên',
];
const men = [
  'Minh Khang',
  'Hoàng Nam',
  'Quốc Bảo',
  'Trọng Nghĩa',
  'Đức Huy',
  'Tuấn Kiệt',
  'Phúc An',
  'Thanh Tín',
  'Minh Trí',
  'Gia Hưng',
  'Quang Huy',
  'Hữu Phúc',
  'Bá Long',
  'Quốc Tuấn',
  'Bảo Khôi',
  'Duy Khánh',
  'Nhật Minh',
];
const name = (i, w) =>
  pick(surnames, i * 7 + Math.floor(i / 17)) +
  ' ' +
  pick(w ? women : men, i * 11 + Math.floor(i / 20));
const cities = [
  ['Vĩnh Long', 'Phường Trà Vinh'],
  ['Cần Thơ', 'Phường Ninh Kiều'],
  ['Thành phố Hồ Chí Minh', 'Phường Sài Gòn'],
  ['Hà Nội', 'Phường Ba Đình'],
  ['Đà Nẵng', 'Phường Hải Châu'],
  ['Đồng Tháp', 'Phường Mỹ Tho'],
  ['An Giang', 'Phường Long Xuyên'],
  ['Cà Mau', 'Phường Tân Thành'],
];
const subjectData = [
  [
    'Toán',
    'Hàm số và đọc đồ thị',
    'Hệ phương trình và bài toán thực tế',
    'Sư phạm Toán',
    'Giải từng bước và đối chiếu lỗi sai',
    120000,
  ],
  [
    'Vật lý',
    'Chuyển động và đồ thị vận tốc',
    'Điện học và mạch nối tiếp',
    'Sư phạm Vật lý',
    'Dùng sơ đồ và phân tích đơn vị đo',
    160000,
  ],
  [
    'Hóa học',
    'Cân bằng phương trình phản ứng',
    'Bài tập tính theo số mol',
    'Sư phạm Hóa học',
    'Tóm tắt dữ kiện trước khi tính',
    150000,
  ],
  [
    'Sinh học',
    'Cấu trúc tế bào',
    'Di truyền Mendel cơ bản',
    'Sư phạm Sinh học',
    'Vẽ sơ đồ và ôn bằng câu hỏi',
    140000,
  ],
  [
    'Ngữ văn',
    'Lập dàn ý nghị luận',
    'Đọc hiểu và phân tích dẫn chứng',
    'Sư phạm Ngữ văn',
    'Góp ý bài viết theo từng tiêu chí',
    130000,
  ],
  [
    'Tiếng Anh',
    'Thì trong tiếng Anh và ngữ cảnh',
    'Giao tiếp theo tình huống hằng ngày',
    'Ngôn ngữ Anh',
    'Thực hành hội thoại và sửa lỗi phát âm',
    145000,
  ],
  [
    'Lịch sử',
    'Lập dòng thời gian sự kiện',
    'So sánh nguyên nhân và hệ quả',
    'Sư phạm Lịch sử',
    'Lập sơ đồ và luyện câu hỏi vận dụng',
    110000,
  ],
  [
    'Địa lý',
    'Đọc biểu đồ dân số',
    'Kỹ năng phân tích bản đồ',
    'Sư phạm Địa lý',
    'Đọc bản đồ, bảng số và nhận xét biểu đồ',
    110000,
  ],
  [
    'Tin học',
    'Biến, điều kiện và vòng lặp',
    'Thiết kế bài toán nhỏ bằng Scratch',
    'Công nghệ thông tin',
    'Thực hành trên ví dụ nhỏ và sửa lỗi cùng nhau',
    150000,
  ],
  [
    'IELTS / TOEIC',
    'IELTS Writing Task 2',
    'IELTS Speaking Part 2',
    'Ngôn ngữ Anh',
    'Chấm theo tiêu chí và xây lộ trình IELTS 6.5–7.0',
    245000,
  ],
];
const programs = Array.from({ length: 100 }, (_, i) =>
  pick([0, 5, 1, 4, 9, 0, 2, 8, 5, 3, 9, 6, 0, 7, 1, 4, 5, 8, 2, 9], i),
);
const bookStatuses = ['completed', 'accepted', 'pending', 'rejected', 'cancelled'];
const v = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'; // sẵn trong seed gốc; chỉ minh họa trình phát
const proofLink = 'https://example.org/'; // liên kết thử điều hướng, không phải biểu mẫu thi
const notes = [
  'Ôn lại phần còn nhầm trước buổi tiếp theo.',
  'Soạn một câu hỏi để trao đổi trước giờ học.',
  'Hoàn thành bài vận dụng và lưu cách giải.',
  'Đọc lại phản hồi sau buổi học.',
];
const reports = [
  'Tài khoản nhắn nhiều lần ngoài nội dung buổi học.',
  'Cần xem lại nội dung trao đổi về lịch học.',
  'Cần kiểm tra lời mời giao dịch bên ngoài nền tảng.',
];
const mediaKinds = ['course', 'assessment', 'video'];
// Draw glyphs as vectors so the demo also works in a container without system fonts.
const glyph = {
  D: '110101101101110',
  E: '111100110100111',
  M: '101111111101101',
  O: '111101101101111',
  0: '111101101101111',
  1: '010110010010111',
  2: '111001111100111',
  3: '111001111001111',
  4: '101101111001001',
  5: '111100111001111',
  6: '111100111101111',
  7: '111001010010010',
  8: '111101111101111',
  9: '111101111001111',
};
const draw = (label, x, y, scale, color) =>
  '<g fill="' +
  color +
  '">' +
  Array.from(label, (char, i) =>
    Array.from(glyph[char] || '', (on, j) =>
      on !== '1'
        ? ''
        : '<rect x="' +
          (x + (i * 4 + (j % 3)) * scale) +
          '" y="' +
          (y + Math.floor(j / 3) * scale) +
          '" width="' +
          scale +
          '" height="' +
          scale +
          '"/>',
    ).join(''),
  ).join('') +
  '</g>';
const svg = (i, kind) =>
  Buffer.from(
    kind === 'avatar'
      ? '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" fill="' +
          pick(['#1d4ed8', '#0f766e', '#4338ca', '#0369a1', '#334155'], i) +
          '"/><circle cx="96" cy="79" r="32" fill="#ffffff" opacity=".86"/><path d="M34 176c2-62 122-62 124 0" fill="#ffffff" opacity=".86"/>' +
          draw(pad(i), 80, 148, 3, '#1e293b') +
          '</svg>'
      : '<svg xmlns="http://www.w3.org/2000/svg" width="528" height="320"><rect width="528" height="320" fill="#eff6ff"/><rect x="20" y="20" width="488" height="280" rx="12" fill="white" stroke="#3b82f6"/>' +
          draw('DEMO', 158, 72, 14, '#1e40af') +
          draw(pad(i), 225, 186, 7, '#334155') +
          '<path d="M76 253h376" stroke="' +
          (kind === 'attachment' ? '#0f766e' : '#93c5fd') +
          '" stroke-width="10"/></svg>',
  );
const file = (i, k) => sharp(svg(i, k)).png().toBuffer();
const saveObject = async (kind, b) => {
  const k = await putPrivate(kind, b);
  objects.push([kind, k]);
  return k;
};
const seq = (n) => Array.from({ length: n }, (_, i) => i);
try {
  if ((await rows("SELECT GET_LOCK('tutorconnect_demo100_seed_v1', 8) locked"))[0].locked !== 1)
    throw Error('Dang co tien trinh nap du lieu.');
  await rows("SET SESSION time_zone = '+07:00'");
  await cx.beginTransaction();
  if ((await rows('SELECT 1 FROM users WHERE Email=?', [marker])).length) {
    console.log('Bo demo100 da duoc nap. Khong tao trung va khong ghi de.');
    await cx.rollback();
    await cx.end();
    process.exit(0);
  }
  // Keep the existing lookup catalogue intact and resolve keys by name, not any constant IDs.
  const grades = await rows('SELECT GradeID,GradeName,GradeGroup FROM grade_levels');
  const subjects = await rows('SELECT SubjectID,SubjectName FROM subjects');
  const gid = (g) => grades.find((x) => x.GradeName === g)?.GradeID;
  const sid = (s) => subjects.find((x) => x.SubjectName === s)?.SubjectID;
  for (const [s] of subjectData) if (!sid(s)) throw Error('Thieu mon trong seed v3.7: ' + s);
  for (const g of [
    'Lớp 7',
    'Lớp 8',
    'Lớp 9',
    'Lớp 10',
    'Lớp 11',
    'Lớp 12',
    'Đại học / Người đi làm',
  ])
    if (!gid(g)) throw Error('Thieu cap lop: ' + g);
  const pass = await hash('TutorDemo100!', { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const user = (FullName, Email, Role, ago) =>
    add('users', { FullName, Email, Role, PasswordHash: pass, CreatedAt: stamp(ago) });
  const admin = await user('Quản trị TutorConnect Demo', marker, 'admin', -195);
  await add('privacy_admin_roles', { user_id: admin, scope: 'super' });
  const tutors = [],
    students = [],
    classList = [],
    tutorAvailability = new Set(),
    studentAvailability = new Set();
  const avail = async (t, id, d, slot) => {
    const k = [id, d, slot].join(':');
    const tset = t === 'tutor' ? tutorAvailability : studentAvailability;
    if (tset.has(k)) return;
    tset.add(k);
    await add(t + '_availability', {
      [t === 'tutor' ? 'TutorID' : 'UserID']: id,
      DayOfWeek: d,
      Slot: slot,
    });
  };
  for (const i of seq(100)) {
    const p = programs[i],
      [subject, topic, next, degree, method, base] = subjectData[p];
    const secondary = [1, 2, 3].includes(p)
      ? 0
      : p === 0
        ? 1
        : p === 5
          ? 9
          : p === 9
            ? 5
            : p === 6
              ? 7
              : p === 7
                ? 6
                : p === 8
                  ? 0
                  : 0;
    const city = pick(cities, i * 5 + Math.floor(i / 8)),
      woman = i % 2 === 0;
    const publicStatus = i < 92 ? 'approved' : i < 98 ? 'pending' : 'rejected';
    const mode = pick(['both', 'online', 'both', 'offline', 'online'], i);
    const grade =
      p === 9
        ? 'Đại học / Người đi làm'
        : p === 8
          ? pick(['Lớp 7', 'Lớp 8', 'Lớp 9'], i)
          : [1, 2, 3].includes(p)
            ? pick(['Lớp 10', 'Lớp 11', 'Lớp 12'], i)
            : pick(['Lớp 8', 'Lớp 9', 'Lớp 10', 'Lớp 11', 'Lớp 12'], i);
    const experience = 1 + ((i * 7) % 12),
      rate = base + pick([-10000, 0, 10000, 20000, 30000], i + 1),
      defaultRate = rate - 10000;
    const tutorName = name(i, woman);
    const tu = await user(tutorName, email('giasu', i), 'tutor', -185 + (i % 18));
    const ti = await add('tutors', {
      UserID: tu,
      Headline: subject + ' · ' + (p === 9 ? 'Lộ trình IELTS 6.5–7.0' : grade),
      Bio:
        'Mình dạy ' +
        subject +
        ' theo tiến độ cá nhân. Buổi đầu kiểm tra kiến thức về ' +
        topic.toLowerCase() +
        ', sau đó lập lộ trình và ghi nhận phần cần luyện thêm.',
      Education: 'Cử nhân ' + degree + ' (hồ sơ minh họa)',
      Occupation: i % 3 === 0 ? 'Gia sư bán thời gian' : 'Gia sư độc lập',
      ExperienceYears: experience,
      HourlyRate: defaultRate,
      City: city[0],
      District: city[1],
      TeachingMode: mode,
      Gender: woman ? 'female' : 'male',
      BirthYear: new Date(localNow).getUTCFullYear() - 23 - experience,
      Status: publicStatus,
      Goals:
        p === 9 ? 'IELTS 6.5|IELTS Writing|IELTS Speaking|Luyện thi IELTS' : topic + '|' + next,
      TeachingMethod: method,
      Achievements:
        p === 9
          ? 'IELTS 8.0 (minh họa)'
          : 'Xây bộ đề ôn tập ' + grade.toLowerCase() + ' (minh họa)',
      CreatedAt: stamp(-184 + (i % 18)),
      SubmittedAt: stamp(-165 + (i % 18)),
      ReviewedAt: publicStatus === 'pending' ? null : stamp(-155 + (i % 18)),
      ReviewNote:
        publicStatus === 'rejected' ? 'Cần bổ sung minh chứng chuyên môn đọc được.' : null,
    });
    const primaryRate = i % 5 === 1 ? defaultRate : rate;
    await add('tutor_subjects', {
      TutorID: ti,
      SubjectID: sid(subject),
      HourlyRate: i % 5 === 1 ? null : primaryRate,
    });
    if (i % 4 !== 3)
      await add('tutor_subjects', {
        TutorID: ti,
        SubjectID: sid(subjectData[secondary][0]),
        HourlyRate: Math.max(defaultRate + 30000, subjectData[secondary][5]),
      });
    await add('tutor_grades', { TutorID: ti, GradeID: gid(grade) });
    if (i % 3 === 0 && p !== 9) {
      const g2 =
        grade === 'Lớp 12'
          ? 'Lớp 11'
          : grade === 'Lớp 7'
            ? 'Lớp 8'
            : 'Lớp ' + (Number(grade.slice(4)) + 1);
      await add('tutor_grades', { TutorID: ti, GradeID: gid(g2) });
    }
    const avatar = await file(i, 'avatar');
    await add('profile_images', { UserID: tu, MimeType: 'image/png', Payload: avatar });
    const evidence = await file(i, 'evidence');
    await add('tutor_documents', {
      TutorID: ti,
      Kind: 'degree',
      Title: 'Minh chứng tổng hợp DEMO ' + pad(i),
      Issuer: 'Dữ liệu tổng hợp, không phải giấy tờ',
      Mime: 'image/png',
      Payload: Buffer.alloc(0),
      Sha256: createHash('sha256').update(evidence).digest('hex'),
      ObjectKey: await saveObject('evidence', evidence),
      ByteCount: evidence.length,
      Status: publicStatus === 'approved' ? 'verified' : publicStatus,
      AdminNote: publicStatus === 'rejected' ? 'Mẫu minh chứng bị từ chối.' : null,
      CreatedAt: stamp(-12),
      ReviewedAt: publicStatus === 'pending' ? null : stamp(-9),
      PurgeAt: stamp(25),
    });
    await add('tutor_trial_settings', {
      TutorID: ti,
      Mode: i % 5 === 4 ? 'off' : i % 3 === 0 ? 'free' : 'paid',
      Price: i % 5 !== 4 && i % 3 !== 0 ? 60000 + (i % 5) * 10000 : 0,
    });
    const so = await user(name(i + 125, !woman), email('hocsinh', i), 'student', -130 + (i % 13));
    const group = grades.find((x) => x.GradeID === gid(grade)).GradeGroup;
    await add('student_profiles', {
      UserID: so,
      GradeID: gid(grade),
      City: city[0],
      District: city[1],
      PreferredMode: mode,
      BudgetMax: primaryRate + pick([0, 10000, 30000, 50000], i),
      Goals:
        p === 9
          ? 'Mục tiêu IELTS 6.5, cần luyện Writing và Speaking.'
          : 'Củng cố ' + topic.toLowerCase() + ' và luyện ' + next.toLowerCase() + '.',
    });
    await add('student_subjects', { UserID: so, SubjectID: sid(subject) });
    if (i % 7 === 0)
      await add('student_subjects', { UserID: so, SubjectID: sid(subjectData[secondary][0]) });
    let child = null;
    if (i >= 5 && i < 80 && p !== 9) {
      child = await add('family_children', {
        guardian_id: so,
        nickname: 'Bé ' + pick(['Bông', 'An', 'Vy', 'Minh', 'Na', 'Sóc', 'Mây', 'Khôi'], i),
        grade_label: group,
        created_at: stamp(-104),
      });
      await add('family_consents', {
        child_id: child,
        actor_id: so,
        purpose: 'private_learning',
        version: '2026-12-15',
        action: 'grant',
        recorded_at: stamp(-104),
      });
    }
    tutors.push({
      id: ti,
      u: tu,
      subject,
      s: sid(subject),
      secondary: sid(subjectData[secondary][0]),
      g: gid(grade),
      grade,
      mode,
      price: primaryRate,
      topic,
      next,
      status: publicStatus,
      p,
    });
    students.push({ id: so, child });
    await add('recommendation_preferences', {
      UserID: so,
      Focus: p === 9 ? 'ielts' : 'none',
      UseHistory: i % 5 !== 4 ? 1 : 0,
    });
    await add('personal_calendar_notes', {
      UserID: i % 2 === 0 ? so : tu,
      Title: pick(
        [
          'Ôn bài sau giờ học',
          'Chuẩn bị giáo án',
          'Nộp bài luyện tập',
          'Kiểm tra thiết bị học trực tuyến',
        ],
        i,
      ),
      NoteDate: date(i % 22),
      StartTime: '16:00:00',
      EndTime: '17:00:00',
      Color: pick(['blue', 'green', 'orange', 'purple'], i),
      Description: pick(notes, i),
      IsBusy: i % 4 === 0 ? 1 : 0,
    });
  }
  // Extra children create several households with two linked learners; no birth dates or legal names.
  for (const st of students.filter((x) => x.child).slice(0, 100 - counts.family_children)) {
    const c = await add('family_children', {
      guardian_id: st.id,
      nickname: 'Bé Mít',
      grade_label: 'Tiểu học',
      created_at: stamp(-65),
    });
    await add('family_consents', {
      child_id: c,
      actor_id: st.id,
      purpose: 'private_learning',
      version: '2026-12-15',
      action: 'grant',
      recorded_at: stamp(-65),
    });
  }
  for (const i of seq(100)) {
    const t = tutors[i],
      st = students[i];
    const peer =
      t.status === 'approved'
        ? t
        : tutors.find((x) => x.status === 'approved' && x.p === t.p) || tutors[0];
    await add('favorites', { UserID: st.id, TutorID: peer.id, CreatedAt: stamp(-10 + (i % 5)) });
    const hh = i % 5 !== 4;
    if (hh)
      for (const days of i % 4 === 0 ? [-13, -6] : [-8]) {
        await add('recommendation_history', {
          UserID: st.id,
          TutorID: peer.id,
          ViewDay: date(days),
        });
        await add('tutor_views', { UserID: st.id, TutorID: peer.id, ViewedAt: stamp(days) });
      }
  }
  const makeBooking = async (i, t, st, d, status, o = {}) => {
    const slot = slotDay(d);
    await avail('tutor', t.id, slot, 'evening');
    await avail('student', st.id, slot, 'evening');
    const created =
      d < 0
        ? stamp(d - 3, '08:00:00')
        : o.expired
          ? stamp(-3, '08:00:00')
          : new Date(localNow).toISOString().slice(0, 19).replace('T', ' ');
    const request = await add('tutor_requests', {
      StudentUserID: st.id,
      TutorID: t.id,
      SubjectID: t.s,
      GradeID: t.g,
      Mode: t.mode === 'offline' ? 'offline' : 'online',
      SessionsPerWeek: 1,
      Message: 'Mong được học ' + t.subject + ' và củng cố ' + t.topic.toLowerCase() + '.',
      Status: status,
      LessonDate: date(d),
      LessonTime: timeslot,
      QuotedRate: o.price ?? t.price,
      HoldUntilUtc: status === 'pending' ? plusMinutes(600) : o.expired ? utc(-2) : null,
      HoldExpiredUtc: o.expired ? utc(-2) : null,
      CreatedAt: created,
      UpdatedAt: d < 0 ? stamp(d, '20:30:00') : created,
    });
    if (st.child) await add('booking_children', { request_id: request, child_id: st.child });
    const c = { request, i, t, st, d, status, rate: o.price ?? t.price, created };
    classList.push(c);
    return c;
  };
  for (const i of seq(100)) {
    const original = tutors[i],
      t =
        i < 92
          ? original
          : tutors.find((x) => x.status === 'approved' && x.p === original.p) || tutors[0];
    const d = -(5 + i),
      st = students[i];
    const trial = i < 25 && i % 5 !== 4;
    const usingTrial = trial && i < 92;
    const p = usingTrial ? (i % 3 === 0 ? 0 : 60000 + (i % 5) * 10000) : t.price;
    const b = await makeBooking(i, t, st, d, 'completed', { price: p });
    if (usingTrial) {
      await add('lesson_plan_items', {
        RequestID: b.request,
        SeriesID: null,
        Kind: p ? 'trial-paid' : 'trial-free',
        Price: p,
      });
      await add('lesson_trials', { RequestID: b.request, TutorID: t.id, StudentID: st.id });
    }
    const ReviewID = await add('reviews', {
      RequestID: b.request,
      TutorID: t.id,
      StudentUserID: st.id,
      Rating: i % 15 === 6 ? 3 : i % 4 === 0 ? 4 : 5,
      Comment:
        pick(
          [
            'Giải thích dễ hiểu và có ví dụ cụ thể về ',
            'Buổi học đúng giờ, em nắm được phần ',
            'Bài tập vừa sức, hữu ích khi ôn lại ',
          ],
          i,
        ) +
        t.topic.toLowerCase() +
        '.',
      CreatedAt: stamp(d + 1),
    });
    if (i % 3 !== 2)
      await add('lesson_review_replies', {
        ReviewID,
        AuthorID: t.u,
        Body: 'Cảm ơn bạn. Buổi sau mình sẽ dành thời gian luyện ' + t.next.toLowerCase() + '.',
        UpdatedAt: stamp(d + 2),
      });
    await add('lesson_logs', {
      RequestID: b.request,
      Covered:
        'Cùng ôn ' + t.topic.toLowerCase() + ', làm hai câu có hướng dẫn và một câu tự giải.',
      Improve: pick(
        [
          'Ghi đủ bước và kiểm tra kết quả.',
          'Chủ động nêu phần chưa hiểu.',
          'Tập trình bày câu trả lời theo thứ tự.',
        ],
        i,
      ),
      NextGoal: 'Tự giải hoặc trình bày một ví dụ về ' + t.next.toLowerCase() + '.',
      HomeworkTitle: 'Luyện tập: ' + t.next,
      HomeworkDue: date(d + 6),
      HomeworkStatus: pick(['done', 'submitted', 'assigned', 'redo', 'done'], i),
      CreatedAt: stamp(d, '20:10:00'),
      UpdatedAt: stamp(d + 1),
    });
    const cv = await add('conversations', {
      StudentUserID: st.id,
      TutorUserID: t.u,
      CreatedAt: stamp(d - 4),
      LastMessageAt: stamp(d - 3, '10:30:00'),
    });
    const m1 = await add('direct_messages', {
      ConvID: cv,
      SenderID: st.id,
      Body:
        'Em muốn học ' +
        t.subject +
        '. Mình có thể ôn ' +
        t.topic.toLowerCase() +
        ' trước không ạ?',
      CreatedAt: stamp(d - 4),
      ReadAt: stamp(d - 3, '10:30:00'),
    });
    const m2 = await add('direct_messages', {
      ConvID: cv,
      SenderID: t.u,
      Body: 'Được nhé. Em chuẩn bị một bài từng làm sai để mình cùng phân tích.',
      CreatedAt: stamp(d - 3, '10:30:00'),
      ReadAt: i % 2 === 0 ? stamp(d - 3, '11:00:00') : null,
    });
    const [reader, seen] = i % 2 === 0 ? [st.id, m2] : [t.u, m1];
    await add('chat_seen', {
      Scope: 'direct',
      ThreadID: cv,
      UserID: reader,
      MessageID: seen,
      UpdatedAt: stamp(d - 3, '11:00:00'),
    });
    await add('booking_messages', {
      RequestID: b.request,
      SenderID: t.u,
      Body:
        i % 3 === 0
          ? 'Mình sẽ gửi bài ôn sau buổi. Em ghi lại phần còn vướng nhé.'
          : 'Em mở sẵn vở và bài tập để mình bắt đầu đúng giờ nhé.',
      CreatedAt: stamp(d - 1, '17:30:00'),
    });
    const img = await file(i, 'attachment');
    await add('private_chat_attachments', {
      Scope: 'direct',
      ThreadID: cv,
      SenderID: t.u,
      FileName: 'bai-tap-minh-hoa-' + pad(i) + '.png',
      Mime: 'image/png',
      Bytes: img.length,
      StoreKey: await saveObject('attachment', img),
      CreatedAt: stamp(d - 3, '10:30:00'),
    });
    await add('notifications', {
      UserID: st.id,
      RequestID: b.request,
      Body: 'Gia sư đã gửi nhận xét sau buổi ' + t.subject + '.',
      IsRead: +(i % 3 !== 0),
      Kind: 'booking',
      Ref: b.request,
      CreatedAt: stamp(d, '20:10:00'),
    });
    await add('lesson_reminder_log', {
      RequestID: b.request,
      UserID: st.id,
      LessonDate: date(d),
      LessonTime: timeslot,
      OffsetMinutes: 1440,
      SentAt: stamp(d - 1, timeslot),
    });
    if (i < 8) {
      await add('review_reports', {
        ReviewID,
        ReporterID: t.u,
        Reason: i % 2 === 0 ? 'other' : 'fake',
        Detail: 'Yêu cầu kiểm tra lại nội dung đánh giá (tình huống thử).',
        Status: i < 3 ? 'open' : 'dismissed',
        AdminNote: i < 3 ? null : 'Đã đối chiếu lịch học và giữ đánh giá.',
        CreatedAt: stamp(d + 2),
        ResolvedAt: i < 3 ? null : stamp(d + 3),
      });
      await add('trust_user_reports', {
        Scope: 'direct',
        ThreadID: cv,
        ReporterID: st.id,
        SubjectID: t.u,
        Reason: pick(['spam', 'other', 'off_platform'], i),
        Detail: pick(reports, i) + ' (minh họa)',
        Status: i < 3 ? 'pending' : 'dismissed',
        ReviewedBy: i < 3 ? null : admin,
        CreatedAt: stamp(d + 2),
        ReviewedAt: i < 3 ? null : stamp(d + 3),
      });
    }
    if (i % 5 !== 4) {
      await add('fit_consents', {
        UserID: st.id,
        ConsentKey: createHash('sha256').update(email('hocsinh', i)).digest('hex').slice(0, 32),
      });
      const another = tutors.find((x) => x.p === t.p && x.id !== t.id && x.status === 'approved');
      if (i < 25 && another)
        await add('fit_feedback', {
          UserID: st.id,
          TutorID: another.id,
          Reason: pick(['price', 'schedule', 'style', 'location', 'other'], i),
        });
      for (const fd of i % 4 === 0 ? [-12, -7] : [-8])
        await add('fit_impressions', {
          UserID: st.id,
          TutorID: t.id,
          ExposureDay: date(fd),
          ExposedAt: stamp(fd),
        });
    }
  }
  for (const i of seq(30)) {
    const t = tutors[i],
      st = students[i];
    const s = pick(bookStatuses.slice(1), i);
    const b = await makeBooking(i, t, st, 2 + (i % 18), s, {
      expired: s === 'cancelled' && i % 8 === 3,
    });
    await add('notifications', {
      UserID: s === 'pending' ? t.u : st.id,
      RequestID: b.request,
      Body: {
        pending: 'Bạn có yêu cầu học mới.',
        accepted: 'Buổi học đã được xác nhận.',
        rejected: 'Gia sư không nhận được buổi học này.',
        cancelled: 'Buổi học đã được hủy.',
      }[s],
      Kind: 'booking',
      Ref: b.request,
    });
    if (s === 'accepted') {
      await avail('tutor', t.id, slotDay(b.d + 1), 'evening');
      await avail('student', st.id, slotDay(b.d + 1), 'evening');
      await add('booking_reschedules', {
        RequestID: b.request,
        ProposedBy: st.id,
        OldDate: date(b.d),
        OldTime: timeslot,
        NewDate: date(b.d + 1),
        NewTime: timeslot,
        Status: 'pending',
        OpenRequestID: b.request,
        Note: 'Xin dời sang tối hôm sau vì trùng lịch kiểm tra.',
      });
    }
    if (s === 'cancelled' && i % 8 === 7) {
      await add('lesson_disputes', {
        RequestID: b.request,
        ReporterID: st.id,
        Kind: 'late-cancel',
        Status: 'open',
      });
      await add('lesson_dispute_notes', {
        RequestID: b.request,
        UserID: st.id,
        Evidence: 'Xin quản trị viên xem lại thời điểm thông báo hủy.',
      });
    }
  }
  for (const i of seq(12)) {
    const t = tutors[30 + i],
      st = students[30 + i],
      first = 4 + i;
    const series = await add('lesson_series', {
      StudentID: st.id,
      TutorID: t.id,
      FirstDate: date(first),
      LessonTime: timeslot,
      Weeks: 4,
      Price: t.price,
    });
    for (const w of seq(4)) {
      const b = await makeBooking(30 + i, t, st, first + 7 * w, 'accepted');
      await add('lesson_plan_items', {
        RequestID: b.request,
        SeriesID: series,
        Kind: 'series',
        Price: t.price,
      });
    }
  }
  for (const [i, b] of classList
    .filter((x) => x.rate > 0 && ['completed', 'accepted'].includes(x.status))
    .slice(0, 100)
    .entries()) {
    const isPaid = i % 17 !== 16,
      when =
        b.d < 0
          ? stamp(b.d - 2, '10:00:00')
          : new Date(localNow).toISOString().slice(0, 19).replace('T', ' ');
    const pay = await add('booking_payments', {
      RequestID: b.request,
      Provider: 'demo',
      Reference: 'TC100DEMO' + pad(i),
      AmountVnd: b.rate,
      Status: isPaid ? 'paid' : 'failed',
      StartedMs: Date.parse(when.replace(' ', 'T') + '+07:00'),
      CreatedAt: when,
      PaidAt: isPaid ? when : null,
      ActiveRequestID: isPaid ? b.request : null,
    });
    if (!isPaid) continue;
    await add('tutor_ledger_entries', {
      RequestID: b.request,
      PaymentID: pay,
      OperationKey: 'capture:' + pay,
      Kind: 'capture',
      GrossDelta: b.rate,
      FeeDelta: Math.round(b.rate / 10),
      CommissionBps: 1000,
      Reason: 'Thanh toán mô phỏng TutorConnect Demo',
      CreatedAt: when,
    });
    if (i % 9 === 0 && b.status === 'completed')
      await add('tutor_ledger_entries', {
        RequestID: b.request,
        PaymentID: pay,
        ActorID: admin,
        OperationKey: 'demo-settle-' + pad(i),
        Kind: 'settle',
        GrossDelta: 0,
        FeeDelta: 0,
        CommissionBps: 1000,
        Reason: 'Đã đối soát mô phỏng',
        CreatedAt: stamp(b.d + 2),
      });
  }
  for (const i of seq(100)) {
    const t = tutors[i];
    const kind = i < 50 ? 'course' : pick(mediaKinds, i + 1);
    const status =
      t.status !== 'approved'
        ? 'pending'
        : i % 13 === 10
          ? 'rejected'
          : i % 13 === 12
            ? 'pending'
            : 'approved';
    const visibility =
      i < 4 ? (i === 0 ? 'enrolled' : 'public') : i % 2 === 0 ? 'enrolled' : 'public';
    const label = { course: 'Khóa ôn', assessment: 'Bài kiểm tra', video: 'Video minh họa' }[kind];
    const id = await add('tutor_media', {
      TutorID: t.id,
      SubjectID: t.s,
      Kind: kind,
      Visibility: visibility,
      Title: label + ': ' + t.topic,
      Description:
        (kind === 'assessment'
          ? 'Liên kết mẫu chỉ kiểm tra điều hướng, không phải đề thi thật. '
          : kind === 'video'
            ? 'Dùng video mẫu để kiểm tra trình phát. '
            : 'Khung bài học và liên kết video mẫu để kiểm tra giao diện. ') +
        'Nội dung đề xuất: ' +
        t.next +
        '.',
      Url: kind === 'video' ? v : kind === 'assessment' ? proofLink : '',
      Status: status,
      AdminNote: status === 'rejected' ? 'Cần bổ sung học liệu gốc trước khi công bố.' : null,
      CreatedAt: stamp(-10 + (i % 6)),
      ReviewedAt: status === 'pending' ? null : stamp(-4 + (i % 3)),
    });
    if (kind === 'course')
      for (const [s, ln] of ['Khởi động: ' + t.topic, 'Vận dụng: ' + t.next].entries())
        await add('media_lessons', { MediaID: id, SortOrder: s, Title: ln, Url: v });
    if (status !== 'pending')
      await add('admin_audit', {
        AdminID: admin,
        Action: 'media.' + status,
        TargetType: 'media',
        TargetID: id,
        Detail: 'Quyết định minh họa',
        CreatedAt: stamp(-4 + (i % 3)),
      });
    if (t.status !== 'pending' && (i % 3 === 0 || t.status === 'rejected'))
      await add('admin_audit', {
        AdminID: admin,
        Action: 'tutor.' + t.status,
        TargetType: 'tutor',
        TargetID: t.id,
        Detail: 'Xét hồ sơ tổng hợp',
        CreatedAt: stamp(-155 + (i % 18)),
      });
  }
  // Three clearly labeled records for a quick access-control demonstration.
  const demoTutor = tutors[0];
  for (const [scope, subject, title] of [
    ['public', demoTutor.s, 'Toán: kiểm tra đầu vào công khai (demo)'],
    ['enrolled', demoTutor.s, 'Toán: bài kiểm tra dành cho học viên (demo)'],
    ['enrolled', demoTutor.secondary, 'Vật lý: bài kiểm tra dành cho học viên (demo)'],
  ])
    await add('tutor_media', {
      TutorID: demoTutor.id,
      SubjectID: subject,
      Kind: 'assessment',
      Visibility: scope,
      Title: title,
      Description:
        'Chỉ minh họa phân quyền và điều hướng. Liên kết không chấm điểm và không thu thông tin cá nhân.',
      Url: proofLink,
      Status: 'approved',
      CreatedAt: stamp(-1),
      ReviewedAt: stamp(-1),
    });
  await rows(`UPDATE tutors t JOIN users u ON u.UserID=t.UserID
  LEFT JOIN (SELECT TutorID,COUNT(*) cnt,AVG(Rating) av FROM reviews WHERE IsVisible=1 GROUP BY TutorID) r ON r.TutorID=t.TutorID
  LEFT JOIN (SELECT TutorID,COUNT(*) cnt FROM tutor_views GROUP BY TutorID) v ON v.TutorID=t.TutorID
  SET t.ReviewCount=COALESCE(r.cnt,0), t.AvgRating=COALESCE(r.av,0), t.ViewCount=COALESCE(v.cnt,0)
  WHERE u.Email LIKE 'giasu%@tc100.test'`);
  // Fail the entire import if any generated booking does not match the catalogue or its stored quote.
  const [audit] =
    await rows(`SELECT COUNT(*) n FROM tutor_requests r JOIN users u ON r.StudentUserID=u.UserID
 LEFT JOIN tutor_subjects ts ON ts.TutorID=r.TutorID AND ts.SubjectID=r.SubjectID
 LEFT JOIN booking_payments p ON p.RequestID=r.RequestID
 WHERE u.Email LIKE 'hocsinh%@tc100.test' AND (ts.SubjectID IS NULL OR (p.PaymentID IS NOT NULL AND p.AmountVnd<>r.QuotedRate))`);
  if (Number(audit.n) !== 0 || counts.tutors !== 100 || counts.student_profiles !== 100)
    throw Error('Du lieu demo khong dat kiem tra tinh nhat quan.');
  if (process.argv.includes('--rollback-check'))
    throw Error('Rollback check requested (no commit).');
  await cx.commit();
  done = true;
  console.log(
    JSON.stringify(
      { newRows: counts, total: Object.values(counts).reduce((a, b) => a + b, 0) },
      null,
      2,
    ),
  );
} catch (err) {
  if (!done) {
    await cx.rollback().catch(() => {});
    await Promise.allSettled(objects.map(([k, id]) => deletePrivate(k, id)));
  }
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await cx.end().catch(() => {});
}
