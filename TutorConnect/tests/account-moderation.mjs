import { fixtureLogin } from './fixture-login-path.mjs';
// End-to-end: run only against a disposable database seeded with the standard demo accounts.
// TC_MODERATION_TEST=isolated TC_URL=http://127.0.0.1:33921 node tests/account-moderation.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../backend/package.json', import.meta.url));
const { WebSocket } = require('ws');
const base = process.env.TC_URL || '';
assert.equal(process.env.TC_MODERATION_TEST, 'isolated');
assert(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const password = 'password';
const addr = (prefix) => prefix + '@giasu.local';
const staffPwd = 'TutorConnect-Test-2026!';

async function call(path, { cookie, method = 'GET', payload, status = 200 } = {}) {
  const r = await fetch(
    base +
      (path === '/login/admin' || String(cookie || '').startsWith('tc_admin_session=')
        ? '/admin-api'
        : '/api') +
      path,
    {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    },
  );
  const value = await r.json();
  assert.equal(r.status, status, path + ' ' + JSON.stringify(value));
  return { value, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const data = async (p, cookie, method = 'GET', payload, status = 200) =>
  (await call(p, { cookie, method, payload, status })).value;
const login = (email, pwd = password, status = 200) =>
  call(fixtureLogin(email), { method: 'POST', payload: { email, password: pwd }, status });
const staff = await login(addr('admin'));
const student = await login(addr('lananh'));
const tutor = await login(addr('triet'));
const outsider = await login(addr('huy'));
const tutorId = (await data('/tutors', student.cookie)).items.find(
  (x) => x.name === tutor.value.name,
).id;
const bookingItems = await data('/bookings', student.cookie);
const activeBookings = bookingItems.map((b) => [b.id, b.status, b.lessonPrice]);
assert.equal((await data('/tutors/' + tutorId, tutor.cookie)).isOwn, true);
const legacy = (await data('/admin/trust', staff.cookie)).find(
  (r) => r.detail === 'Báo cáo trước nâng cấp kiểm tra bảo toàn DB.',
);
assert(legacy && legacy.status === 'pending' && legacy.evidence === null);
const create = async (scope) =>
  data(
    '/privacy/admin/roles',
    staff.cookie,
    'POST',
    { name: 'Quản trị ' + scope, email: addr('qa-' + scope), password: staffPwd, scope },
    201,
  );
await create('safety');
await create('vetting');
const safety = await login(addr('qa-safety'), staffPwd);
const vetter = await login(addr('qa-vetting'), staffPwd);
await data('/admin/trust', vetter.cookie, 'GET', undefined, 403);
await data('/admin/trust', student.cookie, 'GET', undefined, 403);
await data('/admin/trust', undefined, 'GET', undefined, 401);
const start = await data('/conversations', student.cookie, 'POST', { tutorId });
const conversation = '/conversations/' + start.id;
const privateFiller = 'Tin nhắn không được báo cáo, không xuất hiện cho quản trị.';
const flagged = 'Minh họa: đề nghị thanh toán ngoài hệ thống.';
await data(conversation + '/messages', tutor.cookie, 'POST', { text: privateFiller }, 201);
const message = await data(
  conversation + '/messages',
  tutor.cookie,
  'POST',
  { text: flagged },
  201,
);
const someMine = await data(
  conversation + '/messages',
  student.cookie,
  'POST',
  { text: 'Tin nhắn riêng của người gửi báo cáo.' },
  201,
);
const detail = { reason: 'off_platform', detail: 'Đề nghị kiểm tra hành vi trong tin nhắn mẫu.' };
await data(
  conversation + '/report',
  outsider.cookie,
  'POST',
  { ...detail, messageId: message.id },
  404,
);
await data(
  conversation + '/report',
  student.cookie,
  'POST',
  { ...detail, messageId: someMine.id },
  404,
);
const exact = await data(
  conversation + '/report',
  student.cookie,
  'POST',
  { ...detail, messageId: message.id },
  201,
);
await data(
  conversation + '/report',
  student.cookie,
  'POST',
  { ...detail, messageId: message.id },
  409,
);
await data(conversation, staff.cookie, 'GET', undefined, 403);
let report = (await data('/admin/trust', safety.cookie)).find((x) => x.id === exact.id);
assert.equal(report.evidence, flagged);
assert.equal(report.subjectId, tutor.value.id);
assert(!JSON.stringify(report).includes(privateFiller));
assert((await data('/admin/trust/summary', safety.cookie)).open >= 2);
await data('/tutors/' + tutorId + '/report', tutor.cookie, 'POST', detail, 400);
const prof = await data(
  '/tutors/' + tutorId + '/report',
  student.cookie,
  'POST',
  { ...detail, reason: 'fake_credentials' },
  201,
);
assert.equal(
  (await data('/admin/trust', safety.cookie)).find((x) => x.id === prof.id).scope,
  'profile',
);
await data('/admin/trust/' + prof.id, safety.cookie, 'PATCH', {
  status: 'dismissed',
  note: 'Không tìm thấy căn cứ xác minh.',
});
assert((await data('/me', tutor.cookie)).id === tutor.value.id);
const booking = bookingItems.find(
  (x) => x.tutorId === tutorId && ['accepted', 'pending', 'completed'].includes(x.status),
);
let bookReport;
if (booking) {
  const route = '/bookings/' + booking.id;
  const m = await data(
    route + '/messages',
    tutor.cookie,
    'POST',
    { text: 'Tin nhắn buổi học dành để kiểm thử.' },
    201,
  );
  bookReport = await data(
    route + '/report',
    student.cookie,
    'POST',
    { ...detail, messageId: m.id },
    201,
  );
  const saved = (await data('/admin/trust', safety.cookie)).find((x) => x.id === bookReport.id);
  assert.equal(saved.evidence, 'Tin nhắn buổi học dành để kiểm thử.');
  await data('/admin/trust/' + bookReport.id, safety.cookie, 'PATCH', {
    status: 'resolved',
    action: 'warn',
    note: 'Đã xem xét và chọn mức cảnh cáo.',
    publicReason: 'Cảnh cáo vì nội dung chưa phù hợp nội quy.',
  });
  assert(
    (await data('/notifications', tutor.cookie)).some(
      (n) => n.kind === 'moderation' && n.text.includes('Cảnh cáo vì'),
    ),
  );
}
await data('/admin/trust/' + exact.id, safety.cookie, 'PATCH', {
  status: 'reviewing',
  note: 'Đang đối chiếu với nội quy.',
});
assert((await data('/admin/trust?status=reviewing', safety.cookie)).some((x) => x.id === exact.id));
await data(
  '/admin/trust/' + exact.id,
  safety.cookie,
  'PATCH',
  {
    status: 'resolved',
    action: 'suspend',
    note: 'Đã xem xét bằng chứng cụ thể.',
    publicReason: 'Đã xác minh hành vi mời giao dịch ngoài nền tảng.',
  },
  400,
);
const ws = new WebSocket(base.replace(/^http/, 'ws') + '/api/chat/ws', {
  headers: { Origin: new URL(base).origin, cookie: tutor.cookie },
});
const close = AbortSignal.timeout(8000);
await new Promise((resolve, reject) => {
  ws.once('open', resolve);
  ws.once('error', reject);
  close.addEventListener('abort', () => reject(close.reason));
});
const closed = new Promise((resolve, reject) => {
  ws.once('close', resolve);
  close.addEventListener('abort', () => reject(close.reason));
});
const sse = await fetch(base + '/api' + conversation + '/live', {
  headers: { cookie: tutor.cookie },
  signal: close,
});
assert.match(sse.headers.get('content-type'), /^text\/event-stream/);
const stream = sse.body.getReader();
assert(!(await stream.read()).done);
const action = {
  status: 'resolved',
  action: 'suspend',
  days: 3,
  note: 'Đã xem xét bằng chứng cụ thể.',
  publicReason: 'Đã xác minh hành vi mời giao dịch ngoài nền tảng.',
};
await data('/admin/trust/' + exact.id, safety.cookie, 'PATCH', action);
await closed;
for (let end = false; !end; ) end = (await stream.read()).done;
assert.equal(await data('/me', tutor.cookie), null);
await data('/bookings', tutor.cookie, 'GET', undefined, 401);
await data('/tutors/' + tutorId, undefined, 'GET', undefined, 404);
await data('/admin/users/' + tutor.value.id, staff.cookie, 'PATCH', { active: true }, 409);
assert.deepEqual(
  (await data('/bookings', student.cookie)).map((b) => [b.id, b.status, b.lessonPrice]),
  activeBookings,
);
await login(addr('triet'), 'wrong', 401);
const blocked = await login(addr('triet'), password, 423);
assert.equal(blocked.value.discipline.reportId, exact.id);
assert.equal(blocked.value.discipline.reason, action.publicReason);
assert(Date.parse(blocked.value.discipline.until) > Date.now() + 2 * 86400_000);
assert(!JSON.stringify(blocked.value).includes(student.value.name));
await data(
  '/trust/appeals',
  undefined,
  'POST',
  {
    email: addr('triet'),
    password,
    reportId: exact.id + 99,
    text: 'Ví dụ khiếu nại không tồn tại.',
  },
  404,
);
const appeal = await data(
  '/trust/appeals',
  undefined,
  'POST',
  {
    email: addr('triet'),
    password,
    reportId: exact.id,
    text: 'Xin xem lại vụ việc và hoàn cảnh của tin nhắn.',
  },
  201,
);
await data(
  '/trust/appeals',
  undefined,
  'POST',
  { email: addr('triet'), password, reportId: exact.id, text: 'Ví dụ khiếu nại trùng lần hai.' },
  409,
);
assert.equal((await login(addr('triet'), password, 423)).value.discipline.appealStatus, 'pending');
assert((await data('/admin/trust/appeals', safety.cookie)).some((x) => x.id === appeal.id));
await data('/admin/trust/appeals/' + appeal.id, safety.cookie, 'PATCH', {
  status: 'accepted',
  note: 'Đã đối chiếu lại và chấp nhận khiếu nại.',
});
assert.equal(await data('/me', tutor.cookie), null);
const relogin = await login(addr('triet'));
assert.equal((await data('/me', relogin.cookie)).id, tutor.value.id);
assert(
  (await data('/notifications', relogin.cookie)).some((n) =>
    n.text.includes('Đã chấp nhận khiếu nại'),
  ),
);
const freshCase = await data('/tutors/' + tutorId + '/report', student.cookie, 'POST', detail, 201);
await data('/admin/trust/' + freshCase.id, safety.cookie, 'PATCH', {
  ...action,
  action: 'ban',
  days: undefined,
});
const perm = await login(addr('triet'), password, 423);
assert.equal(perm.value.discipline.until, null);
const permAppeal = await data(
  '/trust/appeals',
  undefined,
  'POST',
  {
    email: addr('triet'),
    password,
    reportId: freshCase.id,
    text: 'Xin giải thích quyết định không thời hạn.',
  },
  201,
);
await data('/admin/trust/appeals/' + permAppeal.id, safety.cookie, 'PATCH', {
  status: 'rejected',
  note: 'Đã xác minh, giữ nguyên quyết định xử lý.',
});
const reject = (await login(addr('triet'), password, 423)).value.discipline;
assert.equal(reject.appealStatus, 'rejected');
assert.match(reject.appealResolution, /giữ nguyên/);
// Exercise expiry using another account so the rejected ban remains intact.
const secondTutor = (await data('/tutors', student.cookie)).items.find((x) => x.id !== tutorId);
const release = await data(
  '/tutors/' + secondTutor.id + '/report',
  outsider.cookie,
  'POST',
  detail,
  201,
);
const observed = (await data('/admin/trust', safety.cookie)).find((x) => x.id === release.id);
const bounced = await data('/admin/trust/' + release.id, safety.cookie, 'PATCH', {
  ...action,
  days: 1,
});
assert(bounced.ok);
const mysql = require('mysql2/promise');
const c = await mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT),
});
await c.execute('UPDATE trust_account_locks SET EndsAt=NOW()-INTERVAL 1 SECOND WHERE ReportID=?', [
  release.id,
]);
for (let i = 0; i < 24; i++) {
  const [rows] = await c.execute('SELECT IsActive FROM users WHERE UserID=?', [observed.subjectId]);
  if (rows[0].IsActive) break;
  await new Promise((resolve) => setTimeout(resolve, 750));
  if (i === 23) assert.fail('Worker tự động mở khóa chưa chạy');
}
const [audit] = await c.execute(
  "SELECT Action FROM admin_audit WHERE TargetType IN ('trust-report','trust-appeal') AND Action IN ('trust.suspend','trust.ban','trust.appeal.accepted','trust.appeal.rejected')",
);
assert.equal(audit.length, 5);
await c.end();
console.log(
  'Moderation API: preserved legacy rows and booking state; profile, exact chat evidence, permissions, review, warning, lock, WS/SSE disconnect, appeal (accept/reject), auto expiry and session revocation OK.',
);
