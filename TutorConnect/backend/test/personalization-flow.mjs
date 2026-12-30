// End-to-end test; only run using a disposable local database seeded from database/schema.sql và database/seed.sql.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';

const env = process.env,
  testDb = env.DB_NAME || '',
  local = ['127.0.0.1', 'localhost', '[::1]'];
const base = new URL(env.TC_URL || 'http://127.0.0.1:8080');
assert.equal(env.TC_V34_FIXTURE, '1');
assert.match(testDb, /(?:^|_)test(?:_|$)/);
assert.ok(local.includes(base.hostname) && local.includes(env.DB_HOST || '127.0.0.1'));
const cx = await mysql.createConnection({
  database: testDb,
  user: env.DB_USER || 'tutorconnect',
  password: env.DB_PASSWORD || '',
  host: env.DB_HOST || '127.0.0.1',
  port: Number(env.DB_PORT || 3306),
});
const emails = [];
function client() {
  let cookie = '';
  return async (path, method = 'GET', payload, expected = 200) => {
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
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = await r.json();
    assert.equal(
      r.status,
      expected,
      method +
        ' ' +
        path +
        (r.status >= 400 && expected < 400 ? ' ' + (data.error || r.status) : ''),
    );
    return data;
  };
}
const path = '/preferences/recommendations',
  guest = client(),
  student = client(),
  other = client();
async function register(send) {
  const email = 'fixture-rec-' + randomUUID() + '@example.test';
  const u = await send(
    '/register',
    'POST',
    {
      email,
      name: 'Tài khoản kiểm thử gợi ý',
      password: 'fixture-only-password-34!',
      role: 'student',
    },
    201,
  );
  emails.push(email);
  return u;
}
const recommend = (send, criteria) => send('/recommend', 'POST', criteria || {});
const context = (x) => x.items.flatMap((t) => t.contextReasons || []).join('\n');
try {
  await guest(path, 'GET', undefined, 401);
  const u = await register(student);
  await register(other);
  for (const s of [student, other]) assert.equal((await s(path)).historyEnabled, false);
  const exact = await recommend(guest, {
    goal: 'IELTS',
    subjectIds: [6, 10],
    mode: 'online',
    must: ['subject', 'mode'],
  });
  assert.equal(exact.items[0].id, 10);
  assert.match(exact.items[0].contextReasons.join(' '), /chuyên luyện IELTS/);
  assert.match(
    exact.items.find((t) => t.id === 4).contextReasons.join(' '),
    /chưa có đủ thông tin/,
  );
  const strict = await recommend(guest, {
    goal: 'IELTS',
    subjectIds: [6, 10],
    mode: 'online',
    city: 'Hải Phòng',
    must: ['subject', 'mode', 'city'],
  });
  assert.equal(strict.items.length, 0);
  await student('/profile', 'PATCH', {
    subjectIds: [1],
    gradeId: 9,
    mode: 'offline',
    goal: 'Giải Toán lớp 9',
  });
  await student('/favorites/10', 'PUT');
  await student('/tutors/3');
  assert.equal((await student(path)).viewDays, 0);
  assert.equal(
    (await recommend(student, { discoverInterests: true })).personalization.historyUsed,
    false,
  );

  await student(path, 'PUT', { focus: 'ielts', historyEnabled: true });
  const preferred = await recommend(student);
  assert.equal(preferred.items[0].id, 10);
  assert.equal(preferred.personalization.focus, 'IELTS');
  assert.ok(
    !preferred.criteria.subjectIds.includes(1),
    'Stale profile maths must not erase the saved IELTS preference.',
  );
  const declared = await recommend(student, {
    subjectIds: [1],
    gradeId: 9,
    mode: 'online',
    must: ['subject', 'grade', 'mode'],
  });
  assert.equal(declared.personalization.focus, null);
  assert.equal(declared.personalization.historyUsed, false);
  assert.ok(
    declared.items.length &&
      declared.items.every(
        (x) => x.subjectIds.includes(1) && x.gradeIds.includes(9) && x.mode !== 'offline',
      ),
  );

  const saved = await recommend(student, { discoverInterests: true });
  assert.ok(saved.personalization.historyUsed);
  assert.ok(
    saved.items.length && saved.items.every((x) => x.id !== 10 && !x.favorite),
    'Show new similar tutors rather than duplicating saved cards.',
  );
  await other('/profile', 'PATCH', { goal: 'Mục tiêu IELTS 7.0' });
  const inferred = await recommend(other);
  assert.equal(inferred.items[0].id, 10);
  assert.ok(inferred.items.every((x) => x.subjectIds.some((id) => [6, 10].includes(id))));
  assert.match(context(saved), /đã lưu/);
  assert.equal(
    (await recommend(other, { discoverInterests: true })).personalization.historyUsed,
    false,
  );
  await student('/favorites/10', 'DELETE');
  await student('/tutors/3');
  await student('/tutors/3');
  assert.equal(
    (await student(path)).viewDays,
    1,
    'Refreshes in a single UTC day must deduplicate.',
  );
  assert.equal(
    (await recommend(student, { discoverInterests: true })).personalization.historyUsed,
    false,
  );
  await cx.execute(
    'INSERT INTO recommendation_history (UserID,TutorID,ViewDay) VALUES (?,3,UTC_DATE()-INTERVAL 1 DAY)',
    [u.id],
  );
  const recurring = await recommend(student, { discoverInterests: true });
  assert.ok(recurring.personalization.historyUsed);
  assert.notEqual(recurring.items[0].id, 3);
  assert.match(recurring.items[0].contextReasons.join(' '), /đã xem vào nhiều ngày/);
  await student(path + '/views', 'DELETE');
  assert.equal((await student(path)).viewDays, 0);
  assert.equal(
    (await recommend(student, { discoverInterests: true })).personalization.historyUsed,
    false,
  );
  await student('/tutors/3');
  await student(path, 'PUT', { focus: 'ielts', historyEnabled: false });
  assert.equal((await student(path)).viewDays, 0);
  assert.equal((await recommend(student)).items[0].id, 10);
  console.log(
    'PASS v3.4: authenticated preferences, exact IELTS order and label, mandatory city, explicit request wins, private fav/repeat-view similarity, one-day dedup, no cross-user data, erase and disable.',
  );
} finally {
  for (const email of emails) await cx.execute('DELETE FROM users WHERE Email=?', [email]);
  await cx.end();
}
