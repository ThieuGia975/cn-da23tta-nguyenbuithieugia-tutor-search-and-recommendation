import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { one, rows, tx, write } from './db.js';
import { secret } from './auth.js';
import { HttpError, vnInstant, type User } from './domain.js';
import { clean, idSchema } from './catalog.js';
import { notify } from './bookings.js';

// ===== Cấu hình =====
// Cần GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET và (tùy chọn) GOOGLE_REDIRECT_URI. Không có cấu hình thì mọi chức năng Google báo "chưa bật".
export const FEATURES = {
  calendar: {
    label: 'Google Calendar',
    desc: 'Đẩy lịch học/dạy đã xác nhận vào lịch Google của bạn.',
    scopes: ['https://www.googleapis.com/auth/calendar.events'],
  },
  tasks: {
    label: 'Google Tasks',
    desc: 'Đồng bộ ghi chú cá nhân và bài tập sang danh sách học tập (LearnBridge hoặc tên cũ đã liên kết).',
    scopes: ['https://www.googleapis.com/auth/tasks'],
  },
  classroom: {
    label: 'Google Classroom',
    desc: 'Tạo lớp, mời học sinh và giao bài tập từ nhật ký buổi học.',
    scopes: [
      'https://www.googleapis.com/auth/classroom.courses',
      'https://www.googleapis.com/auth/classroom.coursework.students',
      'https://www.googleapis.com/auth/classroom.rosters',
    ],
  },
  meet: {
    label: 'Google Meet',
    desc: 'Tạo phòng học trực tuyến cho buổi học đã xác nhận.',
    scopes: ['https://www.googleapis.com/auth/meetings.space.created'],
  },
  drive: {
    label: 'Google Drive',
    desc: 'Tải tài liệu học tập lên thư mục học tập (LearnBridge hoặc tên cũ đã liên kết) và chia sẻ cho bên còn lại.',
    scopes: ['https://www.googleapis.com/auth/drive.file'],
  },
  gmail: {
    label: 'Gmail',
    desc: 'Gửi email nhắc lịch/xác nhận từ chính tài khoản Gmail của bạn.',
    scopes: ['https://www.googleapis.com/auth/gmail.send'],
  },
} as const;
export type Feature = keyof typeof FEATURES;
const featureKeys = Object.keys(FEATURES) as Feature[];
const real = {
  calendar: 'https://www.googleapis.com/calendar/v3',
  tasks: 'https://tasks.googleapis.com/tasks/v1',
  classroom: 'https://classroom.googleapis.com/v1',
  meet: 'https://meet.googleapis.com/v2',
  drive: 'https://www.googleapis.com/drive/v3',
  upload: 'https://www.googleapis.com/upload/drive/v3',
  gmail: 'https://gmail.googleapis.com/gmail/v1',
};
// GOOGLE_API_OVERRIDE chỉ dùng cho kiểm thử với máy chủ Google giả.
const api = (key: keyof typeof real, path: string) =>
  (process.env.GOOGLE_API_OVERRIDE ? process.env.GOOGLE_API_OVERRIDE + '/' + key : real[key]) +
  path;
const tokenUrl = () =>
  process.env.GOOGLE_API_OVERRIDE
    ? process.env.GOOGLE_API_OVERRIDE + '/token'
    : 'https://oauth2.googleapis.com/token';
const authUrl = () =>
  process.env.GOOGLE_AUTH_OVERRIDE || 'https://accounts.google.com/o/oauth2/v2/auth';
export function config() {
  const id = (process.env.GOOGLE_CLIENT_ID || '').trim(),
    sec = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  if (!id || !sec) return null;
  const base = (process.env.APP_BASE_URL || '').replace(/\/$/, '');
  const redirect = (
    process.env.GOOGLE_REDIRECT_URI || (base ? base + '/api/google/callback' : '')
  ).trim();
  return redirect ? { id, sec, redirect } : null;
}
const needConfig = () => {
  const c = config();
  if (!c)
    throw new HttpError(
      503,
      'Tích hợp Google chưa được bật trên máy chủ. Quản trị viên cần cấu hình GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET và GOOGLE_REDIRECT_URI.',
    );
  return c;
};

// ===== Mã hóa refresh token khi lưu DB =====
const key = () => scryptSync(process.env.TOKEN_ENC_KEY || secret, 'tutorconnect-google', 32);
export function seal(plain: string) {
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', key(), iv),
    enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
export function unseal(sealed: string) {
  const [iv, tag, enc] = sealed.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

// ===== OAuth =====
const featureList = z
  .array(z.enum(featureKeys as [Feature, ...Feature[]]))
  .min(1)
  .max(6);
export function connectUrl(u: User, rawFeatures: unknown) {
  const c = needConfig(),
    features = featureList.parse(rawFeatures);
  const scopes = ['openid', 'email', ...features.flatMap((f) => FEATURES[f].scopes)];
  const state = jwt.sign({ sub: String(u.id), aud: 'tc-google-state' }, secret, {
    algorithm: 'HS256',
    expiresIn: '10m',
  });
  const q = new URLSearchParams({
    client_id: c.id,
    redirect_uri: c.redirect,
    response_type: 'code',
    scope: scopes.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return { url: authUrl() + '?' + q };
}
async function post(url: string, body: URLSearchParams) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(10000),
  });
  const data: any = await r.json().catch(() => ({}));
  return { ok: r.ok, data };
}
export async function handleCallback(u: User, code: string, state: string) {
  const c = needConfig();
  let sub = 0;
  try {
    const p = jwt.verify(state, secret, { algorithms: ['HS256'], audience: 'tc-google-state' });
    sub = Number((p as any).sub);
  } catch {
    throw new HttpError(400, 'Phiên kết nối Google đã hết hạn. Hãy thử lại.');
  }
  if (sub !== u.id) throw new HttpError(403, 'Phiên kết nối không thuộc tài khoản đang đăng nhập.');
  const t = await post(
    tokenUrl(),
    new URLSearchParams({
      code,
      client_id: c.id,
      client_secret: c.sec,
      redirect_uri: c.redirect,
      grant_type: 'authorization_code',
    }),
  );
  if (!t.ok) throw new HttpError(502, 'Google từ chối mã xác thực. Hãy kết nối lại.');
  const old = await one('SELECT RefreshToken r,Scopes s FROM google_accounts WHERE UserID=?', [
    u.id,
  ]);
  const refresh = t.data.refresh_token || (old ? unseal(old.r) : '');
  if (!refresh)
    throw new HttpError(
      502,
      'Google không trả refresh token. Hãy gỡ quyền của ứng dụng trong tài khoản Google rồi kết nối lại.',
    );
  let email = '';
  try {
    email =
      JSON.parse(
        Buffer.from(String(t.data.id_token || '').split('.')[1] || '', 'base64url').toString(),
      ).email || '';
  } catch {
    /* không bắt buộc */
  }
  const granted = new Set<string>([
    ...String(t.data.scope || '')
      .split(' ')
      .filter(Boolean),
    ...(old ? old.s.split(' ') : []),
  ]);
  await write(
    'INSERT INTO google_accounts (UserID,GoogleEmail,RefreshToken,Scopes) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE GoogleEmail=VALUES(GoogleEmail),RefreshToken=VALUES(RefreshToken),Scopes=VALUES(Scopes)',
    [u.id, email, seal(refresh), [...granted].join(' ')],
  );
  cache.delete(u.id);
}
export async function status(u: User) {
  const c = config(),
    acc = await one(
      'SELECT GoogleEmail email,Scopes scopes,ConnectedAt connectedAt FROM google_accounts WHERE UserID=?',
      [u.id],
    );
  const granted = new Set((acc?.scopes || '').split(' '));
  return {
    configured: !!c,
    connected: !!acc,
    email: acc?.email || '',
    connectedAt: acc?.connectedAt || null,
    features: featureKeys.map((f) => ({
      key: f,
      label: FEATURES[f].label,
      desc: FEATURES[f].desc,
      granted: FEATURES[f].scopes.every((s) => granted.has(s)),
    })),
  };
}
export async function disconnect(u: User) {
  const acc = await one('SELECT RefreshToken r FROM google_accounts WHERE UserID=?', [u.id]);
  if (acc) {
    try {
      await post(
        'https://oauth2.googleapis.com/revoke',
        new URLSearchParams({ token: unseal(acc.r) }),
      );
    } catch {
      /* thu hồi thất bại vẫn xóa token cục bộ */
    }
  }
  await write('DELETE FROM google_accounts WHERE UserID=?', [u.id]);
  await write('DELETE FROM google_sync WHERE UserID=?', [u.id]);
  cache.delete(u.id);
  return { ok: true };
}

// ===== Gọi API =====
const cache = new Map<number, { token: string; until: number }>();
async function accessToken(userId: number, feature: Feature) {
  const c = needConfig();
  const acc = await one('SELECT RefreshToken r,Scopes s FROM google_accounts WHERE UserID=?', [
    userId,
  ]);
  if (!acc)
    throw new HttpError(409, 'Bạn chưa kết nối tài khoản Google. Vào Tích hợp Google để kết nối.');
  const granted = new Set(acc.s.split(' '));
  if (!FEATURES[feature].scopes.every((s) => granted.has(s)))
    throw new HttpError(
      403,
      'Bạn chưa cấp quyền ' +
        FEATURES[feature].label +
        '. Vào Tích hợp Google và bật tính năng này.',
    );
  const hit = cache.get(userId);
  if (hit && hit.until > Date.now() + 60000) return hit.token;
  const t = await post(
    tokenUrl(),
    new URLSearchParams({
      client_id: c.id,
      client_secret: c.sec,
      refresh_token: unseal(acc.r),
      grant_type: 'refresh_token',
    }),
  );
  if (!t.ok) {
    if (t.data?.error === 'invalid_grant') {
      await write('DELETE FROM google_accounts WHERE UserID=?', [userId]);
      cache.delete(userId);
      throw new HttpError(
        401,
        'Quyền truy cập Google đã bị thu hồi hoặc hết hạn. Hãy kết nối lại.',
      );
    }
    throw new HttpError(502, 'Không làm mới được phiên Google. Vui lòng thử lại.');
  }
  cache.set(userId, {
    token: t.data.access_token,
    until: Date.now() + Number(t.data.expires_in || 3600) * 1000,
  });
  return t.data.access_token as string;
}
async function g(
  userId: number,
  feature: Feature,
  url: string,
  init: RequestInit = {},
  allow404 = false,
): Promise<any> {
  const token = await accessToken(userId, feature);
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + token);
  if (typeof init.body === 'string' && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json');
  let r: Response;
  try {
    r = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new HttpError(502, 'Không kết nối được tới Google. Vui lòng thử lại.');
  }
  if (r.status === 404 && allow404) return null;
  if (r.status === 204) return {};
  const data: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(data?.error?.message || data?.error || '').slice(0, 160);
    if (r.status === 401) cache.delete(userId);
    if (r.status === 403 && /not enabled|has not been used|disabled/i.test(m))
      throw new HttpError(
        502,
        'API ' + FEATURES[feature].label + ' chưa được bật trong Google Cloud project. ' + m,
      );
    throw new HttpError(
      r.status === 403 ? 403 : 502,
      'Google trả lỗi (' + r.status + '): ' + (m || 'không rõ nguyên nhân'),
    );
  }
  return data;
}
const mapGet = (userId: number, kind: string, local: number) =>
  one('SELECT ExternalID id,Extra extra FROM google_sync WHERE UserID=? AND Kind=? AND LocalID=?', [
    userId,
    kind,
    local,
  ]);
const mapSet = (userId: number, kind: string, local: number, ext: string, extra = '') =>
  write(
    'INSERT INTO google_sync (UserID,Kind,LocalID,ExternalID,Extra) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE ExternalID=VALUES(ExternalID),Extra=VALUES(Extra)',
    [userId, kind, local, ext, extra],
  );
const mapDel = (userId: number, kind: string, local: number) =>
  write('DELETE FROM google_sync WHERE UserID=? AND Kind=? AND LocalID=?', [userId, kind, local]);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

// ===== Lịch =====
type Lesson = {
  id: number;
  date: string;
  time: string;
  subject: string;
  other: string;
  mode: string;
  meetUrl: string | null;
  status: string;
};
async function myLessons(u: User, onlyId?: number): Promise<Lesson[]> {
  const who = u.role === 'student' ? 'r.StudentUserID=?' : 't.UserID=?',
    peer = u.role === 'student' ? 'tu.FullName' : 'su.FullName';
  return (
    await rows<Lesson>(
      `SELECT r.RequestID id,r.LessonDate date,LEFT(r.LessonTime,5) time,m.SubjectName subject,${peer} other,r.Mode mode,r.Status status,(SELECT MeetUrl FROM booking_meet b WHERE b.RequestID=r.RequestID) meetUrl
  FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN users tu ON tu.UserID=t.UserID JOIN users su ON su.UserID=r.StudentUserID JOIN subjects m ON m.SubjectID=r.SubjectID
  WHERE ${who} AND NOT EXISTS(SELECT 1 FROM booking_children bc WHERE bc.request_id=r.RequestID) AND r.LessonDate IS NOT NULL ${onlyId ? 'AND r.RequestID=?' : ''} ORDER BY r.LessonDate,r.LessonTime LIMIT 200`,
      onlyId ? [u.id, onlyId] : [u.id],
    )
  ).map((x) => ({ ...x, date: String(x.date).slice(0, 10) }));
}
export function eventBody(l: Lesson, role: 'student' | 'tutor') {
  const end = new Date(vnInstant(l.date, l.time) + 3600000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const vn = new Date(end.getTime() + 7 * 3600000),
    endLocal =
      vn.getUTCFullYear() +
      '-' +
      pad(vn.getUTCMonth() + 1) +
      '-' +
      pad(vn.getUTCDate()) +
      'T' +
      pad(vn.getUTCHours()) +
      ':' +
      pad(vn.getUTCMinutes()) +
      ':00+07:00';
  return {
    summary: 'LearnBridge · ' + l.subject + ' · ' + oneLine(l.other),
    description:
      (role === 'student' ? 'Gia sư: ' : 'Học sinh: ') +
      oneLine(l.other) +
      '\nHình thức: ' +
      (l.mode === 'online' ? 'Trực tuyến' : 'Trực tiếp') +
      (l.meetUrl ? '\nPhòng học: ' + l.meetUrl : '') +
      '\nBuổi học 60 phút (giờ Việt Nam). Đồng bộ từ LearnBridge, hãy đổi lịch trên LearnBridge.',
    location: l.meetUrl || undefined,
    start: { dateTime: l.date + 'T' + l.time + ':00+07:00', timeZone: 'Asia/Ho_Chi_Minh' },
    end: { dateTime: endLocal, timeZone: 'Asia/Ho_Chi_Minh' },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] },
    extendedProperties: { private: { tcBooking: String(l.id) } },
  };
}
export async function syncCalendar(u: User, onlyId?: number) {
  await accessToken(u.id, 'calendar');
  const lessons = await myLessons(u, onlyId),
    now = Date.now();
  const out = { created: 0, updated: 0, removed: 0, skipped: 0 };
  const events = api('calendar', '/calendars/primary/events');
  for (const l of lessons) {
    const existing = await mapGet(u.id, 'event', l.id),
      future = vnInstant(l.date, l.time) > now;
    if (l.status !== 'accepted' || !future) {
      // Lịch bị hủy hoặc đã qua: gỡ sự kiện đã đẩy trước đó (chỉ khi chưa hoàn thành).
      if (existing && ['cancelled', 'rejected'].includes(l.status)) {
        await g(
          u.id,
          'calendar',
          events + '/' + encodeURIComponent(existing.id),
          { method: 'DELETE' },
          true,
        );
        await mapDel(u.id, 'event', l.id);
        out.removed++;
      } else out.skipped++;
      continue;
    }
    const body = JSON.stringify(eventBody(l, u.role as 'student' | 'tutor'));
    if (existing) {
      const res = await g(
        u.id,
        'calendar',
        events + '/' + encodeURIComponent(existing.id),
        { method: 'PATCH', body },
        true,
      );
      if (res) {
        out.updated++;
        continue;
      }
    }
    const created = await g(u.id, 'calendar', events, { method: 'POST', body });
    await mapSet(u.id, 'event', l.id, created.id, created.htmlLink || '');
    out.created++;
  }
  return out;
}

// ===== Tasks =====
async function taskList(userId: number) {
  const m = await mapGet(userId, 'tasklist', 0);
  if (m) return m.id;
  const lists = await g(userId, 'tasks', api('tasks', '/users/@me/lists?maxResults=100'));
  const items = lists.items || [];
  let id =
    items.find((x: any) => x.title === 'TutorConnect')?.id ||
    items.find((x: any) => x.title === 'LearnBridge')?.id;
  if (!id)
    id = (
      await g(userId, 'tasks', api('tasks', '/users/@me/lists'), {
        method: 'POST',
        body: JSON.stringify({ title: 'LearnBridge' }),
      })
    ).id;
  await mapSet(userId, 'tasklist', 0, id);
  return id as string;
}
export async function syncTasks(u: User) {
  const list = await taskList(u.id),
    base = api('tasks', '/lists/' + encodeURIComponent(list) + '/tasks');
  const out = { created: 0, updated: 0, completed: 0 };
  const upsert = async (kind: string, local: number, body: Record<string, unknown>) => {
    const ex = await mapGet(u.id, kind, local);
    if (ex) {
      const r = await g(
        u.id,
        'tasks',
        base + '/' + encodeURIComponent(ex.id),
        { method: 'PATCH', body: JSON.stringify(body) },
        true,
      );
      if (r) {
        body.status === 'completed' ? out.completed++ : out.updated++;
        return;
      }
    }
    const c = await g(u.id, 'tasks', base, { method: 'POST', body: JSON.stringify(body) });
    await mapSet(u.id, kind, local, c.id);
    out.created++;
  };
  const notes = await rows(
    'SELECT NoteID id,Title title,NoteDate date,Description d FROM personal_calendar_notes WHERE UserID=? AND NoteDate>=CURRENT_DATE AND NoteDate<DATE_ADD(CURRENT_DATE,INTERVAL 60 DAY) ORDER BY NoteDate LIMIT 50',
    [u.id],
  );
  for (const n of notes)
    await upsert('task_note', n.id, {
      title: n.title,
      notes: n.d || undefined,
      due: String(n.date).slice(0, 10) + 'T00:00:00.000Z',
      status: 'needsAction',
    });
  if (u.role === 'student') {
    const hw = await rows(
      "SELECT l.RequestID id,l.HomeworkTitle title,l.HomeworkDue due,l.HomeworkStatus st,l.NextGoal goal FROM lesson_logs l JOIN tutor_requests r ON r.RequestID=l.RequestID WHERE r.StudentUserID=? AND l.HomeworkTitle<>'' AND NOT EXISTS(SELECT 1 FROM booking_children bc WHERE bc.request_id=r.RequestID) ORDER BY l.LogID DESC LIMIT 30",
      [u.id],
    );
    for (const h of hw) {
      const done = ['submitted', 'done'].includes(h.st);
      await upsert('task_hw', h.id, {
        title: 'Bài tập: ' + h.title,
        notes: 'Mục tiêu buổi tới: ' + h.goal,
        due: h.due ? String(h.due).slice(0, 10) + 'T00:00:00.000Z' : undefined,
        status: done ? 'completed' : 'needsAction',
      });
    }
  }
  return out;
}

// ===== Classroom (gia sư) =====
export async function classroomCourses(u: User) {
  const q = u.role === 'tutor' ? 'teacherId=me' : 'studentId=me';
  const d = await g(
    u.id,
    'classroom',
    api('classroom', '/courses?courseStates=ACTIVE&pageSize=30&' + q),
  );
  return {
    items: (d.courses || []).map((c: any) => ({
      id: c.id,
      name: c.name,
      section: c.section || '',
      link: c.alternateLink || '',
    })),
  };
}
const courseInput = z.object({
  name: clean(120).refine((s) => s.length >= 3),
  section: clean(100).optional(),
  description: clean(500).optional(),
});
export async function createCourse(u: User, raw: unknown) {
  if (u.role !== 'tutor') throw new HttpError(403, 'Chỉ gia sư tạo lớp Classroom.');
  const p = courseInput.parse(raw);
  const c = await g(u.id, 'classroom', api('classroom', '/courses'), {
    method: 'POST',
    body: JSON.stringify({
      name: p.name,
      section: p.section || undefined,
      description: p.description || undefined,
      ownerId: 'me',
      courseState: 'ACTIVE',
    }),
  });
  return { id: c.id, name: c.name, link: c.alternateLink || '' };
}
async function ownBooking(u: User, id: number) {
  const r = await one(
    'SELECT r.RequestID id,r.StudentUserID studentId,t.UserID tutorUserId,r.Status status,s.Email studentEmail,s.FullName studentName,tu.Email tutorEmail,tu.FullName tutorName,r.LessonDate date,LEFT(r.LessonTime,5) time,m.SubjectName subject FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN users s ON s.UserID=r.StudentUserID JOIN users tu ON tu.UserID=t.UserID JOIN subjects m ON m.SubjectID=r.SubjectID WHERE r.RequestID=? AND NOT EXISTS(SELECT 1 FROM booking_children bc WHERE bc.request_id=r.RequestID)',
    [id],
  );
  if (
    !r ||
    !(
      (u.role === 'student' && u.id === r.studentId) ||
      (u.role === 'tutor' && u.id === r.tutorUserId)
    )
  )
    throw new HttpError(404, 'Không tìm thấy buổi học.');
  return r;
}
export async function inviteToCourse(u: User, raw: unknown) {
  const p = z.object({ courseId: z.string().regex(/^\d{3,20}$/), requestId: idSchema }).parse(raw);
  if (u.role !== 'tutor') throw new HttpError(403, 'Chỉ gia sư mời học sinh vào lớp.');
  const b = await ownBooking(u, p.requestId);
  if (!['accepted', 'completed'].includes(b.status))
    throw new HttpError(409, 'Chỉ mời học sinh của buổi học đã xác nhận.');
  await g(u.id, 'classroom', api('classroom', '/invitations'), {
    method: 'POST',
    body: JSON.stringify({ courseId: p.courseId, userId: b.studentEmail, role: 'STUDENT' }),
  });
  return {
    ok: true,
    message:
      'Đã gửi lời mời tới ' +
      b.studentEmail +
      '. Học sinh cần chấp nhận trong Classroom bằng đúng email này.',
  };
}
export async function assignHomework(u: User, raw: unknown) {
  const p = z.object({ courseId: z.string().regex(/^\d{3,20}$/), requestId: idSchema }).parse(raw);
  if (u.role !== 'tutor') throw new HttpError(403, 'Chỉ gia sư giao bài tập.');
  const b = await ownBooking(u, p.requestId);
  const log = await one(
    'SELECT HomeworkTitle t,HomeworkDue due,NextGoal goal,Covered c FROM lesson_logs WHERE RequestID=?',
    [p.requestId],
  );
  if (!log || !log.t)
    throw new HttpError(
      409,
      'Hãy ghi nhật ký buổi học và nhập bài tập trước khi giao qua Classroom.',
    );
  const due = log.due ? String(log.due).slice(0, 10).split('-').map(Number) : null;
  const body: Record<string, unknown> = {
    title: log.t,
    description: 'Nội dung buổi học: ' + log.c + '\nMục tiêu buổi tới: ' + log.goal,
    workType: 'ASSIGNMENT',
    state: 'PUBLISHED',
  };
  if (due)
    Object.assign(body, {
      dueDate: { year: due[0], month: due[1], day: due[2] },
      dueTime: { hours: 16, minutes: 59 },
    });
  const w = await g(u.id, 'classroom', api('classroom', '/courses/' + p.courseId + '/courseWork'), {
    method: 'POST',
    body: JSON.stringify(body),
  });
  await mapSet(u.id, 'class_work', p.requestId, w.id, w.alternateLink || '');
  return {
    ok: true,
    link: w.alternateLink || '',
    message: 'Đã giao bài tập "' + log.t + '" trong Classroom.',
  };
}

// ===== Meet =====
export async function createMeet(u: User, requestId: number) {
  const b = await ownBooking(u, requestId);
  if (u.role !== 'tutor')
    throw new HttpError(403, 'Chỉ gia sư tạo phòng Meet (gia sư là chủ phòng).');
  if (b.status !== 'accepted')
    throw new HttpError(409, 'Chỉ tạo phòng cho buổi học đã được xác nhận.');
  const have = await one('SELECT MeetUrl url FROM booking_meet WHERE RequestID=?', [requestId]);
  if (have) return { url: have.url, created: false };
  const s = await g(u.id, 'meet', api('meet', '/spaces'), {
    method: 'POST',
    body: JSON.stringify({ config: { accessType: 'OPEN' } }),
  });
  if (!s.meetingUri || !/^https:\/\/meet\.google\.com\//.test(s.meetingUri))
    throw new HttpError(502, 'Google không trả liên kết phòng Meet.');
  await tx(async (cx) => {
    await write(
      'INSERT IGNORE INTO booking_meet (RequestID,MeetUrl,SpaceName,CreatedBy) VALUES (?,?,?,?)',
      [requestId, s.meetingUri, s.name || '', u.id],
      cx,
    );
    await notify(
      cx,
      b.studentId,
      requestId,
      'Gia sư đã tạo phòng học Google Meet cho buổi ' +
        b.subject +
        '. Mở yêu cầu học để lấy liên kết.',
    );
  });
  const final = await one('SELECT MeetUrl url FROM booking_meet WHERE RequestID=?', [requestId]);
  return { url: final!.url, created: true };
}

// ===== Drive =====
const mimes: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'text/plain': '.txt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};
const uploadInput = z.object({
  requestId: idSchema,
  name: clean(120).refine((s) => s.length >= 1),
  mime: z.string(),
  dataBase64: z.string().max(5_800_000),
  share: z.boolean().default(true),
});
async function driveFolder(userId: number) {
  const m = await mapGet(userId, 'drive_folder', 0);
  if (m) return m.id;
  const q = encodeURIComponent(
    "(name='TutorConnect' or name='LearnBridge') and mimeType='application/vnd.google-apps.folder' and trashed=false",
  );
  const found = await g(
    userId,
    'drive',
    api('drive', '/files?q=' + q + '&fields=files(id)&pageSize=1'),
  );
  let id = found.files?.[0]?.id;
  if (!id)
    id = (
      await g(userId, 'drive', api('drive', '/files?fields=id'), {
        method: 'POST',
        body: JSON.stringify({
          name: 'LearnBridge',
          mimeType: 'application/vnd.google-apps.folder',
        }),
      })
    ).id;
  await mapSet(userId, 'drive_folder', 0, id);
  return id as string;
}
export function multipart(meta: object, mime: string, data: Buffer, boundary: string) {
  return Buffer.concat([
    Buffer.from(
      '--' +
        boundary +
        '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify(meta) +
        '\r\n--' +
        boundary +
        '\r\nContent-Type: ' +
        mime +
        '\r\n\r\n',
    ),
    data,
    Buffer.from('\r\n--' + boundary + '--'),
  ]);
}
export async function uploadDocument(u: User, raw: unknown) {
  const p = uploadInput.parse(raw);
  if (!mimes[p.mime]) throw new HttpError(400, 'Chỉ hỗ trợ PDF, PNG, JPEG, TXT hoặc DOCX.');
  const data = Buffer.from(p.dataBase64, 'base64');
  if (!data.length || data.length > 4 * 1024 * 1024)
    throw new HttpError(400, 'Tệp phải nhỏ hơn 4 MiB.');
  const b = await ownBooking(u, p.requestId);
  if (!['accepted', 'completed'].includes(b.status))
    throw new HttpError(409, 'Chỉ chia sẻ tài liệu trong buổi học đã xác nhận hoặc hoàn thành.');
  const name = oneLine(p.name).replace(/[\\/]/g, '_').slice(0, 100),
    file = name.toLowerCase().endsWith(mimes[p.mime]) ? name : name + mimes[p.mime];
  const folder = await driveFolder(u.id),
    boundary = 'tc' + randomBytes(8).toString('hex');
  const f = await g(
    u.id,
    'drive',
    api('upload', '/files?uploadType=multipart&fields=id,name,webViewLink'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: multipart(
        { name: file, parents: [folder] },
        p.mime,
        data,
        boundary,
      ) as unknown as BodyInit,
    },
  );
  const peerEmail = u.role === 'student' ? b.tutorEmail : b.studentEmail;
  let shared = false;
  if (p.share) {
    await g(
      u.id,
      'drive',
      api(
        'drive',
        '/files/' + encodeURIComponent(f.id) + '/permissions?sendNotificationEmail=false',
      ),
      {
        method: 'POST',
        body: JSON.stringify({ type: 'user', role: 'reader', emailAddress: peerEmail }),
      },
    );
    shared = true;
  }
  await tx(async (cx) => {
    await write(
      'INSERT INTO shared_documents (RequestID,OwnerID,DriveFileId,Name,WebViewLink) VALUES (?,?,?,?,?)',
      [p.requestId, u.id, f.id, f.name || file, f.webViewLink || ''],
      cx,
    );
    await notify(
      cx,
      u.role === 'student' ? b.tutorUserId : b.studentId,
      p.requestId,
      'Có tài liệu mới được chia sẻ: ' + (f.name || file).slice(0, 80),
      'booking',
    );
  });
  return {
    id: f.id,
    name: f.name || file,
    link: f.webViewLink || '',
    shared,
    note: shared
      ? 'Đã chia sẻ quyền xem cho ' + peerEmail + ' (cần đúng tài khoản Google này để mở).'
      : 'Chưa chia sẻ cho bên còn lại.',
  };
}
export async function listDocuments(u: User, requestId: number) {
  await ownBooking(u, requestId);
  return {
    items: await rows(
      'SELECT d.DocID id,d.Name name,d.WebViewLink link,x.FullName ownerName,d.CreatedAt createdAt FROM shared_documents d JOIN users x ON x.UserID=d.OwnerID WHERE d.RequestID=? ORDER BY d.DocID DESC LIMIT 50',
      [requestId],
    ),
  };
}

// ===== Gmail =====
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
export function rawMessage(to: string, subject: string, body: string) {
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to))
    throw new HttpError(400, 'Địa chỉ email người nhận không hợp lệ.');
  const lines = [
    'To: ' + to,
    'Subject: =?UTF-8?B?' + b64(oneLine(subject)) + '?=',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    b64(body).replace(/.{76}/g, '$&\r\n'),
  ];
  return Buffer.from(lines.join('\r\n')).toString('base64url');
}
export async function sendReminder(u: User, raw: unknown) {
  const p = z.object({ requestId: idSchema, note: clean(300).optional() }).parse(raw);
  const b = await ownBooking(u, p.requestId);
  if (b.status !== 'accepted' || !b.date)
    throw new HttpError(409, 'Chỉ gửi nhắc lịch cho buổi học đã xác nhận.');
  const last = await mapGet(u.id, 'mail', p.requestId);
  if (last && Date.now() - Number(last.extra || 0) < 6 * 3600 * 1000)
    throw new HttpError(429, 'Bạn vừa gửi nhắc lịch cho buổi này. Hãy thử lại sau 6 giờ.');
  const to = u.role === 'student' ? b.tutorEmail : b.studentEmail,
    peer = u.role === 'student' ? b.tutorName : b.studentName,
    when = String(b.date).slice(0, 10).split('-').reverse().join('/') + ' lúc ' + b.time;
  const meet = await one('SELECT MeetUrl url FROM booking_meet WHERE RequestID=?', [p.requestId]);
  const text =
    'Xin chào ' +
    peer +
    ',\n\nĐây là lời nhắc buổi học ' +
    b.subject +
    ' vào ' +
    when +
    ' (giờ Việt Nam, 60 phút) trên LearnBridge.\n' +
    (meet ? 'Phòng học: ' + meet.url + '\n' : '') +
    (p.note ? '\nLời nhắn từ ' + u.name + ': ' + p.note + '\n' : '') +
    '\nEmail này được gửi từ tài khoản Gmail của ' +
    u.name +
    ' qua LearnBridge.';
  await g(u.id, 'gmail', api('gmail', '/users/me/messages/send'), {
    method: 'POST',
    body: JSON.stringify({
      raw: rawMessage(to, 'Nhắc lịch học LearnBridge: ' + b.subject + ' – ' + when, text),
    }),
  });
  await mapSet(u.id, 'mail', p.requestId, 'sent', String(Date.now()));
  return { ok: true, message: 'Đã gửi email nhắc lịch tới ' + to + '.' };
}
// Gọi sau khi gia sư nhận dạy: tự đẩy lịch và gửi email xác nhận nếu người dùng đã bật. Lỗi không làm hỏng thao tác chính.
export async function afterAccepted(requestId: number) {
  if (!config()) return;
  try {
    const b = await one(
      'SELECT r.StudentUserID s,t.UserID t FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID WHERE r.RequestID=?',
      [requestId],
    );
    if (!b) return;
    for (const [id, role] of [
      [b.s, 'student'],
      [b.t, 'tutor'],
    ] as const) {
      const acc = await one('SELECT Scopes s FROM google_accounts WHERE UserID=?', [id]);
      if (!acc) continue;
      const u: User = { id, name: '', email: '', role };
      if (acc.s.includes(FEATURES.calendar.scopes[0]))
        await syncCalendar(u, requestId).catch(() => undefined);
    }
  } catch {
    /* bỏ qua: đồng bộ là tính năng bổ sung */
  }
}
