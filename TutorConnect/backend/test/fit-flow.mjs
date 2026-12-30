// Only use against a disposable schema seeded with demo accounts.
// Confirm DB_NAME contains _test and TC_FIT_TEST_DISPOSABLE=1, then run:
// node backend/test/fit-flow.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';

const env = process.env,
  local = ['127.0.0.1', 'localhost', '[::1]'];
const base = new URL(env.TC_URL || 'http://127.0.0.1:8080'),
  database = env.DB_NAME || '';
assert.equal(env.TC_FIT_TEST_DISPOSABLE, '1');
assert.match(database, /(?:^|_)test(?:_|$)/);
assert.ok(local.includes(base.hostname));
assert.ok(env.TC_DB_SOCKET || local.includes(env.DB_HOST || '127.0.0.1'));
const cx = await mysql.createConnection({
  database,
  user: env.DB_USER || 'tutorconnect',
  password: env.DB_PASSWORD || '',
  host: env.DB_HOST || '127.0.0.1',
  port: Number(env.DB_PORT || 3306),
  socketPath: env.TC_DB_SOCKET,
});

const prefix = 'tc31-fit-' + randomUUID(),
  members = [];
function client() {
  let cookie = '';
  return async (path, method = 'GET', payload, expect = 200) => {
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    };
    const r = await fetch(new URL('/api' + path, base), {
      method,
      headers,
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      signal: AbortSignal.timeout(10000),
    });
    const header = r.headers.get('set-cookie');
    if (header) cookie = header.split(';')[0];
    const body = await r.json();
    assert.equal(
      r.status,
      expect,
      method +
        ' ' +
        path +
        (r.status >= 400 && expect < 400 ? ' – ' + (body.error || r.status) : ''),
    );
    return body;
  };
}
const anon = client(),
  student = client(),
  other = client(),
  admin = client(),
  tutor = client();
async function register(send, n) {
  const email = prefix + '-' + n + '@example.test';
  const u = await send(
    '/register',
    'POST',
    { email, name: 'Người thử nghiệm ' + n, password: 'fit-testing-demo-only!', role: 'student' },
    201,
  );
  members.push(email);
  return u;
}
const criteria = {
  subjectIds: [1],
  gradeId: 12,
  mode: 'online',
  must: ['subject', 'grade', 'mode'],
};
const recommend = (send, p = criteria) => send('/recommend', 'POST', p);
try {
  await anon('/fit', 'GET', undefined, 401);
  await register(student, 1);
  await register(other, 2);
  await admin('/login', 'POST', { email: 'admin@giasu.local', password: 'password' });
  await tutor('/login', 'POST', { email: 'triet@giasu.local', password: 'password' });
  await other('/admin/fit-metrics', 'GET', undefined, 403);
  await tutor('/fit', 'GET', undefined, 403);
  const initial = await recommend(student);
  assert.ok(initial.items.length > 1);
  const before = await admin('/admin/fit-metrics'),
    rank0 = initial.items[0];
  assert.equal(initial.fit.consent, false);
  assert.ok(initial.items.every((t) => !t.fitToken));
  assert.equal((await recommend(anon)).fit, undefined);

  await student('/fit/feedback/' + rank0.id, 'PUT', { reason: 'invalid' }, 400);
  await student('/fit/feedback/' + rank0.id, 'PUT', { reason: 'schedule' });
  const fouled = await recommend(student);
  assert.notEqual(fouled.items[0].id, rank0.id);
  const marked = fouled.items.find((t) => t.id === rank0.id);
  assert.equal(marked.score, rank0.score);
  assert.deepEqual(marked.fitFeedback, { reason: 'schedule', adjustment: 15 });
  assert.equal((await recommend(other)).items[0].id, rank0.id);
  assert.deepEqual((await other('/fit')).feedback, []);
  assert.equal(
    (await recommend(student, { ...criteria, budget: 1, must: [...criteria.must, 'budget'] })).items
      .length,
    0,
  );
  await student('/fit/feedback/' + rank0.id, 'DELETE');
  assert.equal((await recommend(student)).items[0].id, rank0.id);

  await student('/fit/consent', 'PUT', { enabled: true });
  const reco = await recommend(student),
    matched = reco.items.find((t) => t.id === 1);
  assert.equal(matched.fitToken.length, 54);
  const p = { tutorId: matched.id, token: matched.fitToken };
  assert.deepEqual(await other('/fit/impressions', 'POST', p), { recorded: false });
  await other('/fit/consent', 'PUT', { enabled: true });
  assert.deepEqual(await other('/fit/impressions', 'POST', p), { recorded: false });
  assert.deepEqual(await student('/fit/impressions', 'POST', { ...p, tutorId: 2 }), {
    recorded: false,
  });
  assert.deepEqual(await student('/fit/impressions', 'POST', p), { recorded: true });
  assert.deepEqual(await student('/fit/impressions', 'POST', p), { recorded: true });
  let metrics = await admin('/admin/fit-metrics');
  assert.equal(metrics.recent.impressions, before.recent.impressions + 1);
  assert.equal(metrics.recent.requested, before.recent.requested);
  assert.equal(metrics.recent.completed, before.recent.completed);

  let date, slots;
  for (let i = 1; i <= 14; i++) {
    date = new Date(Date.now() + i * 86400000).toISOString().slice(0, 10);
    slots = (await student('/bookings/slots?tutorId=' + matched.id + '&date=' + date)).slots;
    if (slots.length >= 2) break;
  }
  assert.ok(slots?.length >= 2);
  const payload = { tutorId: matched.id, subjectId: 1, mode: 'online', date };
  const unrelated = await student('/bookings', 'POST', { ...payload, time: slots[0] }, 201);
  assert.ok(unrelated.id);
  assert.equal((await admin('/admin/fit-metrics')).recent.requested, before.recent.requested);
  const booking = await student(
    '/bookings',
    'POST',
    { ...payload, time: slots[1], fitToken: matched.fitToken },
    201,
  );
  await tutor('/bookings/' + booking.id, 'PATCH', { action: 'accept' });
  await cx.execute(
    "UPDATE tutor_requests SET LessonDate=UTC_DATE() - INTERVAL 2 DAY,LessonTime='08:00:00' WHERE RequestID=?",
    [booking.id],
  );
  await tutor('/bookings/' + booking.id, 'PATCH', { action: 'complete' });
  metrics = await admin('/admin/fit-metrics');
  assert.equal(metrics.recent.requested, before.recent.requested + 1);
  assert.equal(metrics.recent.completed, before.recent.completed + 1);
  assert.deepEqual(metrics.mature, before.mature);
  // Move only the generated fixture to a completed-window day and verify cohort grouping.
  await cx.execute(
    'UPDATE fit_impressions SET ExposureDay=UTC_DATE() - INTERVAL 8 DAY,ExposedAt=UTC_TIMESTAMP() - INTERVAL 8 DAY WHERE AttributedRequestID=?',
    [booking.id],
  );
  metrics = await admin('/admin/fit-metrics');
  assert.deepEqual(metrics.recent, before.recent);
  assert.equal(metrics.mature.impressions, before.mature.impressions + 1);
  assert.equal(metrics.mature.requested, before.mature.requested + 1);
  assert.equal(metrics.mature.completed, before.mature.completed + 1);
  await student('/fit/consent', 'PUT', { enabled: false });
  assert.deepEqual(await admin('/admin/fit-metrics'), before);
  await student('/fit/consent', 'PUT', { enabled: true });
  assert.deepEqual(await student('/fit/impressions', 'POST', p), { recorded: false });
  console.log(
    'PASS: private feedback/undo, mandatory gate, consent & cross-account token isolation, deduplicated impression, attribution from real booking, completion, opt-out purge and old-token invalidation.',
  );
} finally {
  for (const email of members) await cx.execute('DELETE FROM users WHERE Email=?', [email]);
  await cx.end();
}
