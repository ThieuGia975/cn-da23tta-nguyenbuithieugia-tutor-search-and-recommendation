import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fixtureLogin } from './fixture-login-path.mjs';
const base = new URL(process.env.TC_URL);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.match(process.env.DB_NAME || '', /^tc23_/);
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname));
const { db, one, rows, write } = await import('../backend/dist/db.js');
const { ensureHomework } = await import('../backend/dist/homework.js');
const { verifyHomeworkFile } = await import('../backend/dist/homework-files.js');
const { readPrivate } = await import('../backend/dist/private-objects.js');
const f = (name) => readFileSync(new URL('./fixtures/homework/' + name, import.meta.url));
const math = f('math.pdf'),
  physics = f('physics.pdf');
const env = (name, file, note) => {
  const meta = Buffer.from(JSON.stringify({ name, ...(note !== undefined ? { note } : {}) }));
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(meta.length);
  return Buffer.concat([prefix, meta, file]);
};
const clients = {};
async function req(w, path, method = 'GET', body, expected = 200) {
  const raw = Buffer.isBuffer(body);
  const admin = w === 'admin';
  const r = await fetch(base.origin + (admin ? '/admin-api' : '/api') + path, {
    method,
    headers: {
      ...(body !== undefined
        ? { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }
        : {}),
      ...(clients[w] ? { Cookie: clients[w] } : {}),
    },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const c = r.headers.getSetCookie().find((x) => /^tc_(?:admin_)?session=/.test(x));
  if (c) clients[w] = c.split(';')[0];
  if (!r.headers.get('content-type')?.includes('application/json')) {
    assert.equal(r.status, expected, method + ' ' + path);
    return { data: Buffer.from(await r.arrayBuffer()), headers: r.headers };
  }
  const j = await r.json();
  assert.equal(r.status, expected, JSON.stringify({ method, path, status: r.status, j }));
  return j;
}
const hw = (id, s = '') => '/bookings/' + id + '/homework' + s;
const journal = (title, due) => ({
  covered: 'Nội dung buổi học mẫu',
  improve: 'Luyện kỹ năng mẫu',
  nextGoal: 'Hoàn thành mục tiêu mẫu',
  homeworkTitle: title,
  homeworkDue: due,
});
const date = (n) => new Date(Date.now() + 7 * 3600000 + n * 86400000).toISOString().slice(0, 10);
try {
  for (const w of ['lananh', 'triet', 'huy', 'phuc', 'admin'])
    await req(w, fixtureLogin(w), 'POST', { email: w + '@giasu.local', password: 'password' });
  const guardian = (await one("SELECT UserID id FROM users WHERE Email='lananh@giasu.local'")).id;
  const tid = (
    await one(
      "SELECT TutorID id FROM tutors JOIN users USING(UserID) WHERE Email='triet@giasu.local'",
    )
  ).id;
  const subjects = await rows(
    'SELECT SubjectID id FROM tutor_subjects WHERE TutorID=? ORDER BY SubjectID',
    [tid],
  );
  assert(subjects.length >= 2);
  const [s1, s2] = subjects.map((s) => s.id);
  const create = async (subject, child = null, status = 'completed') => {
    const r = await write(
      'INSERT INTO tutor_requests(StudentUserID,TutorID,SubjectID,Mode,Status,LessonDate,LessonTime) VALUES(?,?,?,?,?,?,?)',
      [guardian, tid, subject, 'online', status, date(-2), '08:00:00'],
    );
    if (child)
      await write('INSERT INTO booking_children(request_id,child_id) VALUES(?,?)', [
        r.insertId,
        child,
      ]);
    return r.insertId;
  };
  const a = await create(s1),
    b = await create(s2),
    c = await create(s1);
  const J = (id) => '/bookings/' + id + '/journal';
  await req('triet', J(a), 'PUT', journal('Bài tập mẫu Toán', date(1)));
  await req('triet', J(b), 'PUT', journal('Bài tập mẫu Vật lý', date(-1)));
  await req('triet', J(c), 'PUT', journal('Bài tập giao diện', date(1)));
  await req('guest', '/homework', 'GET', undefined, 401);
  await req('admin', '/homework', 'GET', undefined, 404);
  await req('phuc', hw(a, '/assignment'), 'PUT', env('de.pdf', math), 404);
  await req('lananh', hw(a, '/assignment'), 'PUT', env('de.pdf', math), 403);
  await req('triet', hw(a, '/submission'), 'POST', { note: 'Không đúng vai trò' }, 403);
  await req(
    'triet',
    hw(a, '/assignment'),
    'PUT',
    env('script.html', Buffer.from('<script>alert(1)</script>')),
    400,
  );
  await req('triet', hw(a, '/assignment'), 'PUT', env('fake.pdf', Buffer.from('not a PDF')), 400);
  assert.equal(
    (await verifyHomeworkFile('test.docx', f('test.docx'))).mime,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  assert.equal(
    (await verifyHomeworkFile('test.xlsx', f('test.xlsx'))).mime,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  await assert.rejects(() => verifyHomeworkFile('test.xlsm', f('test.xlsx')));
  await req('triet', hw(a, '/assignment'), 'PUT', env('de.docx', f('test.docx')));
  await req('triet', hw(b, '/assignment'), 'PUT', env('de.xlsx', f('test.xlsx')));
  const af = await req('lananh', hw(a, '/file/assignment'));
  assert.deepEqual(af.data, f('test.docx'));
  assert.match(af.headers.get('content-disposition'), /^attachment/);
  assert.match(af.headers.get('cache-control'), /no-store/);
  await req('huy', hw(a, '/file/assignment'), 'GET', undefined, 404);
  await req('phuc', hw(a, '/file/assignment'), 'GET', undefined, 404);
  await req('admin', hw(a, '/file/assignment'), 'GET', undefined, 404);
  console.log(
    'PASS assignment upload: real DOCX/XLSX, MIME validation, private ownership and download headers',
  );
  await req('lananh', hw(a, '/submission'), 'POST', env('bai-lam.pdf', math, 'Bài Toán'));
  await req('lananh', hw(b, '/submission'), 'POST', env('bai-lam.pdf', physics, 'Bài Vật lý'));
  await req('lananh', hw(a, '/submission'), 'POST', env('bai-lam.pdf', math, 'duplicate'), 409);
  await req(
    'lananh',
    hw(a, '/review'),
    'PUT',
    { status: 'done', attempt: 1, score: 10, feedback: '' },
    403,
  );
  assert.deepEqual((await req('triet', hw(a, '/file/submission'))).data, math);
  assert.deepEqual((await req('triet', hw(b, '/file/submission'))).data, physics);
  await req('huy', hw(b, '/file/submission'), 'GET', undefined, 404);
  await req('triet', hw(a, '/assignment'), 'PUT', env('de.pdf', math), 409);
  await req('triet', J(a), 'PUT', journal('đổi bài đang nộp', date(1)), 409);
  const all = await req('triet', '/homework?status=submitted');
  assert(all.entries.some((e) => e.bookingId === a) && all.entries.some((e) => e.bookingId === b));
  for (const [subject, yes, no] of [
    [s1, a, b],
    [s2, b, a],
  ]) {
    const data = await req('triet', '/homework?subjectId=' + subject + '&status=submitted');
    assert(data.entries.every((e) => e.subjectId === subject));
    assert(
      data.entries.some((e) => e.bookingId === yes) &&
        !data.entries.some((e) => e.bookingId === no),
    );
  }
  const scoped = await req('triet', '/homework?learner=' + guardian + ':self&status=submitted');
  assert(
    scoped.entries.some((e) => e.bookingId === a) && scoped.entries.some((e) => e.bookingId === b),
  );
  assert(!(await req('phuc', '/homework')).entries.some((e) => [a, b].includes(e.bookingId)));
  assert(!JSON.stringify(all).includes('submission_key'));
  assert(
    (await req('triet', '/homework?status=late')).entries.some(
      (e) => e.bookingId === b && e.homework.late,
    ),
  );
  console.log(
    'PASS same tutor and learner: two subjects, identical file names/different contents, subject/learner/status filters and late flag',
  );
  const ev = {
    assessmentTitle: 'Điểm buổi học',
    score: 7,
    comprehension: 4,
    participation: 4,
    punctuality: 'on_time',
    feedback: 'Nhận xét buổi học',
  };
  await req('triet', '/learning-progress/results/' + a, 'PUT', ev);
  await req(
    'triet',
    hw(a, '/review'),
    'PUT',
    { status: 'done', attempt: 1, score: 11, feedback: 'wrong' },
    400,
  );
  await req(
    'triet',
    hw(a, '/review'),
    'PUT',
    { status: 'done', attempt: 0, score: 8, feedback: 'wrong attempt' },
    409,
  );
  await req('triet', hw(a, '/review'), 'PUT', {
    status: 'done',
    attempt: 1,
    score: 8.5,
    feedback: 'Bài tốt',
  });
  const result = await req(
    'lananh',
    '/learning-progress?bookingId=' +
      a +
      '&from=' +
      date(-2) +
      '&to=' +
      date(-2) +
      '&subjectId=' +
      s1,
  );
  const session = result.sessions.find((x) => x.id === a);
  assert.equal(session.score, 7);
  assert.equal(session.homeworkScore, 8.5);
  assert.equal((await req('lananh', J(b))).entry.homework.score, null);
  assert.equal((await req('lananh', J(a))).entry.homeworkStatus, 'done');
  assert.equal((await req('lananh', J(b))).entry.homeworkStatus, 'submitted');
  const old = (await one('SELECT submission_key k FROM homework_details WHERE request_id=?', [b]))
    .k;
  await req('triet', hw(b, '/review'), 'PUT', {
    status: 'redo',
    attempt: 1,
    score: 4,
    feedback: 'Cần sửa',
  });
  assert.equal((await req('lananh', J(b))).entry.homework.feedback, 'Cần sửa');
  await req('lananh', hw(b, '/submission'), 'POST', env('bai-lam.pdf', math, 'Nộp lại'));
  const again = (await req('triet', J(b))).entry.homework;
  assert.equal(again.attempt, 2);
  assert.equal(again.score, null);
  assert.equal(again.feedback, '');
  assert(
    await one("SELECT 1 FROM private_object_cleanup WHERE kind='learning' AND object_key=?", [old]),
  );
  assert((await req('triet', hw(b, '/file/submission'))).data.equals(math));
  await req(
    'triet',
    hw(b, '/review'),
    'PUT',
    { status: 'done', attempt: 1, score: 8, feedback: 'stale' },
    409,
  );
  await req('triet', hw(b, '/review'), 'PUT', {
    status: 'done',
    attempt: 2,
    score: 9,
    feedback: 'Đạt',
  });
  console.log(
    'PASS grading isolation, separate session score, redo/resubmit, stale review protection, cleanup queue',
  );
  const policy = await req('lananh', '/privacy/policy');
  const child = (
    await req(
      'lananh',
      '/family/children',
      'POST',
      { nickname: 'Ho so kiem thu', grade: 'THCS', agree: true, version: policy.version },
      201,
    )
  ).id;
  const d = await create(s1, child);
  await req('triet', J(d), 'PUT', journal('Bài riêng của con', date(1)));
  await req('triet', hw(d, '/assignment'), 'PUT', env('de.pdf', math));
  await req('lananh', hw(d, '/submission'), 'POST', env('bai.pdf', physics, 'Con làm'));
  const privateKeys = await one(
    'SELECT assignment_key a,submission_key b FROM homework_details WHERE request_id=?',
    [d],
  );
  // Actual child withdrawal/erasure exercised with the same endpoints as existing regression.
  const withdraw = await req('lananh', '/family/children/' + child + '/withdraw', 'POST', {}, 200);
  assert(withdraw);
  await req('triet', hw(d, '/file/submission'), 'GET', undefined, 404);
  assert(!(await req('triet', '/homework')).entries.some((e) => e.bookingId === d));
  await req('lananh', hw(d, '/file/assignment'), 'GET', undefined, 404);
  const deletion = (
    await req(
      'lananh',
      '/privacy/requests',
      'POST',
      { kind: 'child', childId: child, acknowledge: true },
      201,
    )
  ).id;
  await req('admin', '/privacy/admin/requests/' + deletion, 'PATCH', { action: 'execute' });
  assert(!(await one('SELECT 1 FROM homework_details WHERE request_id=?', [d])));
  for (let i = 0; i < 40; i++) {
    if (
      !(await one(
        "SELECT 1 FROM private_object_cleanup WHERE kind='learning' AND object_key IN (?,?)",
        [privateKeys.a, privateKeys.b],
      ))
    )
      break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await assert.rejects(() => readPrivate('learning', privateKeys.a));
  await assert.rejects(() => readPrivate('learning', privateKeys.b));
  console.log(
    'PASS withdrawn child data hidden; erasure removes metadata and both encrypted objects',
  );
  await ensureHomework();
  assert(await one('SELECT 1 FROM homework_details WHERE request_id=?', [a]));
  assert(
    await one("SELECT 1 FROM notifications WHERE UserID=? AND RequestID=? AND Kind='homework'", [
      guardian,
      a,
    ]),
  );
  if (process.env.TC_HOMEWORK_FIXTURE)
    writeFileSync(
      process.env.TC_HOMEWORK_FIXTURE,
      JSON.stringify({
        database: process.env.DB_NAME,
        a,
        b,
        c,
        s1,
        s2,
        guardian,
        tid,
        d,
        privateKeys,
      }),
    );
  console.log('PASS idempotent migration and homework notifications');
} finally {
  await db.end();
}
