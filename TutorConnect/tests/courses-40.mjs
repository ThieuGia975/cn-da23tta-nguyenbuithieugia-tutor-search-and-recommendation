import { fixtureLogin } from './fixture-login-path.mjs';
import assert from 'node:assert/strict';
const base = new URL(process.env.TC_URL);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) &&
    base.pathname === '/' &&
    !base.username &&
    !base.password &&
    !base.search &&
    !base.hash,
);
const ctx = () => ({ cookie: '' });
async function call(p, path, method = 'GET', body, expected = 200) {
  const r = await fetch(
    base.origin +
      (path === '/login/admin' || String(p.cookie || '').startsWith('tc_admin_session=')
        ? '/admin-api'
        : '/api') +
      path,
    {
      method,
      headers: { 'Content-Type': 'application/json', ...(p.cookie ? { Cookie: p.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
  const obj = await r.json();
  assert.equal(r.status, expected, JSON.stringify({ path, method, status: r.status, obj }));
  if (r.headers.get('set-cookie')) p.cookie = r.headers.get('set-cookie').split(';')[0];
  return obj;
}
const admin = ctx(),
  student = ctx(),
  other = ctx(),
  tutor = ctx(),
  guest = ctx();
for (const [p, x] of [
  [admin, 'admin'],
  [student, 'lananh'],
  [other, 'huy'],
  [tutor, 'phuc'],
])
  await call(p, fixtureLogin(x), 'POST', { email: x + '@giasu.local', password: 'password' });
const vetting = ctx(),
  safety = ctx();
for (const [p, scope] of [
  [vetting, 'vetting'],
  [safety, 'safety'],
]) {
  const email = 'qa-course-' + scope + '@demo.test',
    password = 'TutorCourse-QA-2026!';
  await call(
    admin,
    '/privacy/admin/roles',
    'POST',
    { name: 'Kiểm thử quyền ' + scope, email, password, scope },
    201,
  );
  await call(p, fixtureLogin(email), 'POST', { email, password });
}
await call(safety, '/admin/courses', 'GET', undefined, 403);
assert(Array.isArray(await call(vetting, '/admin/courses')));
const owned = await call(tutor, '/tutor/courses');
const subjectId = owned.subjects[0].id;
const lessons = [
  {
    title: 'Bài có thể xem trước',
    body: 'Đoạn nội dung xem trước',
    resourceUrl: '',
    preview: true,
  },
  {
    title: 'Bài chỉ học viên',
    body: 'Nội dung khóa theo đăng ký',
    resourceUrl: 'https://example.test/course-test',
    preview: false,
  },
];
async function publish(price, title) {
  const { id } = await call(
    tutor,
    '/tutor/courses',
    'POST',
    { subjectId, price, title, description: 'Khóa kiểm thử luồng học đầy đủ', lessons },
    201,
  );
  assert(!(await call(guest, '/courses')).some((c) => c.id === id));
  await call(guest, '/courses/' + id, 'GET', undefined, 404);
  const c = await call(tutor, '/tutor/courses/' + id);
  await call(tutor, '/tutor/courses/' + id + '/status', 'POST', {
    action: 'submit',
    revision: c.revision,
  });
  const a = await call(admin, '/admin/courses/' + id);
  assert(a.lessons[1].body.includes('Nội dung khóa'));
  await call(vetting, '/admin/courses/' + id + '/review', 'POST', {
    decision: 'publish',
    revision: a.revision,
    note: '',
  });
  return id;
}
const id = await publish(300000, 'Khóa Toán tự học theo giáo trình');
const free = await publish(0, 'Khóa Toán miễn phí');
const path = '/courses/' + id;
let d = await call(guest, path);
assert.deepEqual(
  d.lessons.map((l) => l.locked),
  [false, true],
);
assert(!JSON.stringify(d).includes('course-test') && !JSON.stringify(d).includes('Nội dung khóa'));
const o = await call(student, path + '/checkout', 'POST', { method: 'transfer-demo' });
assert.equal(o.amount, 300000);
assert.match(o.accountCode, /^DEMO-KTC/);
assert.equal(
  (await call(student, path + '/checkout', 'POST', { method: 'transfer-demo' })).reference,
  o.reference,
);
await call(student, path + '/checkout', 'POST', { method: 'demo' }, 409);
await call(
  other,
  path + '/checkout/confirm-demo',
  'POST',
  { reference: o.reference, accountCode: o.accountCode, amount: o.amount },
  404,
);
await call(
  student,
  path + '/checkout/confirm-demo',
  'POST',
  { reference: o.reference, accountCode: o.accountCode, amount: o.amount - 1 },
  409,
);
await call(
  student,
  path + '/checkout/confirm-demo',
  'POST',
  { reference: o.reference, accountCode: 'DEMO-KTC' + '0'.repeat(24), amount: o.amount },
  409,
);
assert.equal((await call(student, path)).lessons[1].locked, true);
await call(student, path + '/checkout/confirm-demo', 'POST', {
  reference: o.reference,
  accountCode: o.accountCode,
  amount: o.amount,
});
await call(student, path + '/checkout/confirm-demo', 'POST', {
  reference: o.reference,
  accountCode: o.accountCode,
  amount: o.amount,
});
assert.equal((await call(student, path)).lessons[1].body, lessons[1].body);
assert.equal((await call(other, path)).lessons[1].locked, true);
const alt = await call(other, path + '/checkout', 'POST', { method: 'demo' });
assert.notEqual(alt.reference, o.reference);
await call(other, path + '/checkout/confirm-demo', 'POST', { reference: alt.reference });
await call(other, '/courses/' + free + '/enroll', 'POST', {});
await call(other, '/courses/' + free + '/enroll', 'POST', {});
assert.equal((await call(other, '/courses/' + free)).enrollment.amount, 0);
const c = await call(tutor, '/tutor/courses/' + id);
await call(tutor, '/tutor/courses/' + id + '/status', 'POST', {
  action: 'archive',
  revision: c.revision,
});
await call(guest, path, 'GET', undefined, 404);
assert.equal((await call(student, path)).enrollment.amount, 300000);
assert.equal((await call(student, path)).lessons[1].locked, false);
assert.equal(
  (await call(student, '/courses/enrollments/mine')).filter((c) => c.id === id).length,
  1,
);
console.log(
  'PASS courses: tutor scope, admin approval, private content, paid transfer exact amount/account, ordinary demo, free/idempotent enrollment, paid access after archive.',
);
