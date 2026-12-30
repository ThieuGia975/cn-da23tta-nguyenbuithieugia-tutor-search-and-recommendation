import { fixtureLogin } from './fixture-login-path.mjs';
// Integration flow for a disposable local TutorConnect demo with PAYMENT_MODE=demo.
import assert from 'node:assert/strict';
const target = new URL(process.env.TC_URL || 'http://127.0.0.1:33921');
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) &&
    target.pathname === '/' &&
    !target.username &&
    !target.password &&
    !target.search &&
    !target.hash,
);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
const base = target.origin;
async function request(path, { cookie = null, method = 'GET', body, status = 200 } = {}) {
  const r = await fetch(
    base +
      (path === '/login/admin' || String(cookie || '').startsWith('tc_admin_session=')
        ? '/admin-api'
        : '/api') +
      path,
    {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const d = await r.json();
  assert.equal(r.status, status, method + ' ' + path + ' ' + JSON.stringify(d));
  return {
    d,
    cookie: r.headers
      .getSetCookie()
      .find((c) => /^tc_(?:admin_)?session=/.test(c))
      ?.split(';')[0],
  };
}
const login = async (email) =>
  await request(fixtureLogin(email), { method: 'POST', body: { email, password: 'password' } });
const admin = await login('admin@giasu.local'),
  tutor = await login('phuc@giasu.local'),
  student = await login('lananh@giasu.local'),
  outsider = await login('huy@giasu.local');
const get = (p, u, status = 200) => request(p, { cookie: u?.cookie, status }).then((r) => r.d);
const post = (p, u, body, status = 200, method = 'POST') =>
  request(p, { cookie: u?.cookie, method, body, status }).then((r) => r.d);
const { subjects } = await get('/tutor/courses', tutor);
assert.ok(subjects.length, 'seed tutor must have subjects');
const subjectId = subjects[0].id;
const price = 270000;
const payload = {
  title: 'Khóa kỹ năng giải bài tập kiểm thử',
  description: 'Tình huống tích hợp tự động trên dữ liệu mẫu.',
  subjectId,
  price,
  lessons: [
    { title: 'Bài mẫu', body: 'Nội dung thấy trước', resourceUrl: '', preview: true },
    {
      title: 'Bài dành cho người đã đăng ký',
      body: 'Nội dung chỉ dành cho học viên trả phí',
      resourceUrl: 'https://example.test/private-fixture',
      preview: false,
    },
  ],
};
const { id } = await post('/tutor/courses', tutor, payload, 201);
assert.ok(id);
const publicPath = '/courses/' + id,
  tutorPath = '/tutor/courses/' + id,
  controlPath = '/admin/courses/' + id;
await get(publicPath, null, 404);
let course = await get(tutorPath, tutor);
await post(tutorPath + '/status', tutor, { action: 'submit', revision: course.revision });
await get(publicPath, null, 404);
course = await get(controlPath, admin);
await post(controlPath + '/review', admin, {
  decision: 'publish',
  revision: course.revision,
  note: 'Duyệt dữ liệu kiểm thử.',
});
const initial = await get(publicPath, student);
assert.equal(initial.lessons[0].body, payload.lessons[0].body);
assert.equal(initial.lessons[1].body, null);
assert.equal(initial.lessons[1].resourceUrl, null);
const p = '/study-groups';
const { id: gid } = await post(
  p,
  tutor,
  { title: 'Nhóm học kiểm thử liên kết khóa', courseId: id },
  201,
);
const group = p + '/' + gid;
await post(group + '/invite', tutor, { email: 'lananh@giasu.local' }, 404);
await get(group, student, 404);
const order = await post(publicPath + '/checkout', student, { method: 'transfer-demo' });
assert.equal(order.amount, price);
assert.ok(order.reference && order.accountCode && order.reference !== order.accountCode);
const same = await post(publicPath + '/checkout', student, { method: 'transfer-demo' });
assert.equal(same.reference, order.reference);
await post(publicPath + '/checkout', student, { method: 'demo' }, 409);
const confirm = { reference: order.reference, accountCode: order.accountCode, amount: price };
await post(publicPath + '/checkout/confirm-demo', outsider, confirm, 404);
await post(publicPath + '/checkout/confirm-demo', student, { ...confirm, amount: price + 1 }, 409);
await post(
  publicPath + '/checkout/confirm-demo',
  student,
  {
    ...confirm,
    accountCode: order.accountCode.slice(0, -1) + (order.accountCode.endsWith('A') ? 'B' : 'A'),
  },
  409,
);
assert.equal((await get(publicPath, student)).lessons[1].body, null);
const enroll = await post(publicPath + '/checkout/confirm-demo', student, confirm);
assert.equal(enroll.amount, price);
assert.deepEqual(await post(publicPath + '/checkout/confirm-demo', student, confirm), enroll);
assert.equal((await get(publicPath, student)).lessons[1].body, payload.lessons[1].body);
assert.equal((await get(publicPath, outsider)).lessons[1].body, null);
await post(group + '/invite', tutor, { email: 'lananh@giasu.local' }, 201);
assert.ok(
  (await get('/notifications', student)).some(
    (n) => n.kind === 'group_invite' && Number(n.ref) === gid,
  ),
);
await get(group, student, 404);
await post(group + '/invitation', student, { accepted: true });
await get(group, student);
await get(group, outsider, 404);
const ctrl = new AbortController();
const r = await fetch(base + '/api' + group + '/live', {
  headers: { Cookie: student.cookie },
  signal: ctrl.signal,
});
assert.equal(r.status, 200);
assert.ok(r.headers.get('content-type')?.includes('text/event-stream'));
const reader = r.body.getReader(),
  decoder = new TextDecoder();
async function signal() {
  let s = '';
  while (!s.includes('event: refresh')) {
    const x = await reader.read();
    if (x.done) throw new Error('stream closed');
    s += decoder.decode(x.value, { stream: true });
    if (s.length > 4096) throw new Error('unexpected stream data');
  }
  return s;
}
const timer = setTimeout(() => ctrl.abort(), 10000);
try {
  await signal();
  const change = signal();
  const { id: entry } = await post(
    group + '/entries',
    tutor,
    { kind: 'chat', body: 'Nội dung kiểm thử thời gian thực' },
    201,
  );
  await change;
  assert.ok((await get(group, student)).entries.some((e) => e.id === entry));
  await post(
    group + '/entries',
    tutor,
    { kind: 'material', title: 'Tài liệu mẫu', link: 'https://example.test/fixture' },
    201,
  );
  await post(
    group + '/entries',
    tutor,
    {
      kind: 'assignment',
      title: 'Bài tập mẫu',
      body: 'Tóm tắt kiến thức vừa học',
      due: '2027-01-25',
    },
    201,
  );
  const { id: report } = await post(
    group + '/entries/' + entry + '/report',
    student,
    { reason: 'other', description: 'Kiểm thử báo cáo một tin nhắn riêng lẻ.' },
    201,
  );
  assert.ok(
    (await get('/admin/study-groups/reports', admin)).some(
      (r) => r.id === report && r.entryId === entry,
    ),
  );
  await post(
    '/admin/study-groups/reports/' + report,
    admin,
    { decision: 'hide', note: 'Ẩn nội dung kiểm thử.', confirm: true },
    200,
    'PATCH',
  );
  assert.ok(!(await get(group, student)).entries.some((e) => e.id === entry));
  await post(group + '/members/' + student.d.id, tutor, undefined, 200, 'DELETE');
  await get(group, student, 404);
  assert.equal(
    (await get(publicPath, student)).enrollment.amount,
    price,
    'removing from a group must not remove paid course access',
  );
  course = await get(tutorPath, tutor);
  await post(tutorPath + '/status', tutor, { action: 'archive', revision: course.revision });
  await get(publicPath, outsider, 404);
  assert.equal((await get(publicPath, student)).lessons[1].body, payload.lessons[1].body);
} finally {
  clearTimeout(timer);
  ctrl.abort();
}
console.log(
  'PASS: approved course, private lesson, exact payment, idempotency, invite, realtime, instructor material/task, one-item moderation, nonmember denied, archived paid access.',
);
