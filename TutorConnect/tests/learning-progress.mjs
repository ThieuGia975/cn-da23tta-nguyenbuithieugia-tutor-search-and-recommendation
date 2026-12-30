import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { fixtureLogin } from './fixture-login-path.mjs';
const base = new URL(process.env.TC_URL);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.match(process.env.DB_NAME || '', /^tc23_/);
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname));
const { db, one, write } = await import('../backend/dist/db.js');
const { ensureLearningProgress } = await import('../backend/dist/learning-progress.js');
const ctx = () => ({ cookie: '' });
async function call(p, path, method = 'GET', body, expected = 200) {
  const r = await fetch(
    base.origin +
      (path === '/login/admin' || p.cookie.startsWith('tc_admin_session=')
        ? '/admin-api'
        : '/api') +
      path,
    {
      method,
      headers: { 'Content-Type': 'application/json', ...(p.cookie ? { Cookie: p.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
  const value = await r.json();
  assert.equal(r.status, expected, JSON.stringify({ path, status: r.status, value }));
  const cookie = r.headers.getSetCookie().find((c) => /^tc_(?:admin_)?session=/.test(c));
  if (cookie) p.cookie = cookie.split(';')[0];
  return value;
}
async function login(name) {
  const p = ctx();
  await call(p, fixtureLogin(name), 'POST', { email: name + '@giasu.local', password: 'password' });
  return p;
}
const test = (name) => console.log('PASS ' + name);
try {
  const [student, tutor, other, otherTutor, admin] = await Promise.all(
    ['lananh', 'triet', 'huy', 'phuc', 'admin'].map(login),
  );
  const guest = ctx();
  const guardian = (await one("SELECT UserID id FROM users WHERE Email='lananh@giasu.local'")).id;
  const tid = (
    await one(
      "SELECT t.TutorID id FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE u.Email='triet@giasu.local'",
    )
  ).id;
  const sid = (await one('SELECT SubjectID id FROM tutor_subjects WHERE TutorID=? LIMIT 1', [tid]))
    .id;
  const policy = await call(student, '/privacy/policy');
  const makeChild = async (nickname) =>
    (
      await call(
        student,
        '/family/children',
        'POST',
        { nickname, grade: 'THCS', agree: true, version: policy.version },
        201,
      )
    ).id;
  const a = await makeChild('Mẫu tiến độ A'),
    b = await makeChild('Mẫu tiến độ B');
  const date = (offset) =>
    new Date(Date.now() + 7 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
  // Timed booking fixtures: past dates deliberately set on isolated database only. No real user bookings.
  async function booking(childId, status, offset) {
    const result = await write(
      'INSERT INTO tutor_requests(StudentUserID,TutorID,SubjectID,Mode,Status,LessonDate,LessonTime) VALUES(?,?,?,?,?,?,?)',
      [guardian, tid, sid, 'online', status, date(offset), '08:00:00'],
    );
    if (childId)
      await write('INSERT INTO booking_children(request_id,child_id) VALUES(?,?)', [
        result.insertId,
        childId,
      ]);
    return result.insertId;
  }
  const first = await booking(a, 'completed', -3),
    zero = await booking(a, 'completed', -2),
    unscored = await booking(a, 'completed', -1),
    pending = await booking(a, 'accepted', 0),
    separate = await booking(b, 'completed', -3);
  const path = '/learning-progress';
  const report = (p, key, subjectId) =>
    call(
      p,
      path +
        '?' +
        new URLSearchParams({
          learner: key,
          from: date(-5),
          to: date(1),
          ...(subjectId ? { subjectId: String(subjectId) } : {}),
        }),
    );
  const evaluation = (score = 8.5) => ({
    assessmentTitle: 'Bài kiểm tra mẫu',
    score,
    comprehension: 4,
    participation: 3,
    punctuality: 'on_time',
    feedback: 'Nhận xét kiểm thử',
  });
  const save = (p, id, value, code = 200) => call(p, path + '/results/' + id, 'PUT', value, code);
  await call(guest, path, 'GET', undefined, 401);
  await call(admin, path, 'GET', undefined, 404);
  await save(student, first, evaluation(), 403);
  await save(otherTutor, first, evaluation(), 404);
  await save(tutor, pending, evaluation(), 409);
  await save(tutor, first, evaluation(11), 400);
  await save(tutor, first, { ...evaluation(), assessmentTitle: '' }, 400);
  test('authentication, roles, completed-only booking, validation');
  await save(tutor, first, evaluation());
  await save(tutor, zero, evaluation(0));
  await save(tutor, unscored, { ...evaluation(null), assessmentTitle: '' });
  await save(tutor, separate, { ...evaluation(10), feedback: 'Riêng hồ sơ B' });
  const r = await report(student, String(a));
  assert.equal(r.metrics.planned, 4);
  assert.equal(r.metrics.completed, 3);
  assert.equal(r.metrics.scored, 2);
  assert.equal(r.metrics.average, 4.25);
  assert.equal(r.metrics.assessed, 3);
  assert.ok(r.sessions.some((x) => x.id === first && x.score === 8.5 && x.comprehension === 4));
  assert.ok(r.sessions.some((x) => x.id === unscored && x.score === null));
  assert.ok(!JSON.stringify(r).includes('Riêng hồ sơ B'));
  assert.equal(
    r.days.reduce((n, d) => n + d.scored, 0),
    2,
  );
  const teacher = await report(tutor, guardian + ':' + a);
  assert.equal(teacher.metrics.average, 4.25);
  assert.equal(teacher.sessions.length, 4);
  assert(!JSON.stringify(teacher.learners).includes('Mẫu tiến độ'));
  await call(other, path + '?learner=' + a, 'GET', undefined, 404);
  await call(otherTutor, path + '?learner=' + guardian + ':' + a, 'GET', undefined, 404);
  await call(other, path + '?bookingId=' + first, 'GET', undefined, 404);
  const focus = await call(student, path + '?bookingId=' + first);
  assert.equal(focus.selected.key, String(a));
  assert.ok(focus.sessions.some((x) => x.id === first));
  await call(student, path + '?from=2026-02-31&to=2026-03-01', 'GET', undefined, 400);
  await call(student, path + '?from=2020-01-01&to=2026-03-01', 'GET', undefined, 400);
  test('profile/date isolation, focus, counted scores including zero, out-of-range rejection');
  await call(tutor, '/bookings/' + first + '/journal', 'PUT', {
    covered: 'Nội dung mẫu',
    improve: 'Điểm cần luyện',
    nextGoal: 'Đạt mục tiêu mẫu',
    homeworkTitle: 'Bài ôn mẫu',
    homeworkDue: date(3),
  });
  await call(student, '/bookings/' + first + '/journal/homework', 'PATCH', { status: 'submitted' });
  await call(tutor, '/bookings/' + first + '/journal/homework', 'PATCH', { status: 'done' });
  const rr = await report(student, String(a));
  assert.equal(rr.metrics.logs, 1);
  assert.equal(rr.metrics.homework, 1);
  assert.equal(rr.metrics.homeworkDone, 1);
  await save(tutor, first, evaluation(9));
  assert.equal((await report(student, String(a))).metrics.average, 4.5);
  test('linked journal and homework counts, update replaces assessment');
  const otherSubject = (
    await one('SELECT SubjectID id FROM subjects WHERE SubjectID<>? ORDER BY SubjectID LIMIT 1', [
      sid,
    ])
  ).id;
  const g = {
    title: 'Hoàn thành 20 bài mẫu',
    unit: 'bài',
    target: 20,
    current: 4,
    deadline: date(7),
    subjectId: otherSubject,
  };
  const goal = (await call(student, path + '/goals', 'POST', { ...g, learner: String(a) }, 201)).id;
  const goalB = (await call(student, path + '/goals', 'POST', { ...g, learner: String(b) }, 201))
    .id;
  await call(other, path + '/goals', 'POST', { ...g, learner: String(a) }, 404);
  await call(other, path + '/goals/' + goal, 'PUT', g, 404);
  await call(student, path + '/goals/' + goal, 'PUT', { ...g, current: 21 }, 400);
  await call(student, path + '/goals/' + goal, 'PUT', { ...g, current: 20 });
  const filtered = await report(student, String(a), otherSubject);
  assert(filtered.subjects.some((x) => x.id === otherSubject));
  assert.equal(filtered.metrics.planned, 0);
  assert.equal(filtered.goals.length, 1);
  assert.equal(filtered.goals[0].current, 20);
  assert(!(await report(student, String(b))).goals.some((x) => x.id === goal));
  await call(tutor, path + '/goals', 'POST', { ...g, learner: 'self' }, 403);
  test(
    'private measurable goals, distinct profile, goal-only subject filter, bounds and permissions',
  );
  await ensureLearningProgress();
  await ensureLearningProgress();
  assert.equal((await report(student, String(a))).metrics.average, 4.5);
  assert.equal((await report(student, String(a))).goals[0].current, 20);
  test('idempotent migrations and persistence');
  await call(student, '/family/children/' + a + '/withdraw', 'POST', {});
  await call(student, path + '?learner=' + a, 'GET', undefined, 404);
  await call(tutor, path + '?learner=' + guardian + ':' + a, 'GET', undefined, 404);
  await call(student, path + '?bookingId=' + first, 'GET', undefined, 404);
  await save(tutor, first, evaluation(), 404);
  await call(student, path + '/goals/' + goal, 'PUT', g, 404);
  await call(student, path + '/goals/' + goal, 'DELETE', undefined, 404);
  const deletion = (
    await call(
      student,
      '/privacy/requests',
      'POST',
      { kind: 'child', childId: a, acknowledge: true },
      201,
    )
  ).id;
  await call(admin, '/privacy/admin/requests/' + deletion, 'PATCH', { action: 'execute' });
  assert.equal(
    (
      await one('SELECT COUNT(*) n FROM learning_results WHERE request_id IN (?,?,?)', [
        first,
        zero,
        unscored,
      ])
    ).n,
    0,
  );
  assert.equal((await one('SELECT COUNT(*) n FROM learning_goals WHERE child_id=?', [a])).n, 0);
  const remaining = await report(student, String(b));
  assert.equal(remaining.metrics.average, 10);
  assert.equal(remaining.goals[0].id, goalB);
  await call(tutor, path + '/results/' + separate, 'DELETE');
  assert.equal((await report(student, String(b))).metrics.scored, 0);
  await call(student, path + '/goals/' + goalB, 'DELETE');
  assert.equal((await report(student, String(b))).goals.length, 0);
  test('withdrawal immediately blocks, erasure removes only selected child, deletion');
  // Full course workflow: authenticated enrollment and lesson ownership across a course.
  const owned = await call(tutor, '/tutor/courses');
  const body = {
    subjectId: owned.subjects[0].id,
    price: 0,
    title: 'Khóa kiểm thử tiến độ',
    description: 'Khóa học kiểm thử tiến độ riêng',
    lessons: [
      { title: 'Bài thứ nhất', body: 'Nội dung học thử', resourceUrl: '', preview: true },
      { title: 'Bài thứ hai', body: 'Nội dung riêng', resourceUrl: '', preview: false },
    ],
  };
  const course = (await call(tutor, '/tutor/courses', 'POST', body, 201)).id;
  const courseTutor = await call(tutor, '/tutor/courses/' + course);
  await call(tutor, '/tutor/courses/' + course + '/status', 'POST', {
    action: 'submit',
    revision: courseTutor.revision,
  });
  const review = await call(admin, '/admin/courses/' + course);
  await call(admin, '/admin/courses/' + course + '/review', 'POST', {
    decision: 'publish',
    revision: review.revision,
    note: '',
  });
  let detail = await call(student, '/courses/' + course);
  const lesson = detail.lessons[0].id,
    lesson2 = detail.lessons[1].id;
  const coursePath = path + '/courses/' + course + '/lessons/' + lesson;
  await call(student, coursePath, 'PUT', { completed: true }, 404);
  await call(student, '/courses/' + course + '/enroll', 'POST', {});
  await call(other, coursePath, 'PUT', { completed: true }, 404);
  await call(tutor, coursePath, 'PUT', { completed: true }, 403);
  await call(
    student,
    path + '/courses/' + (course + 1000) + '/lessons/' + lesson,
    'PUT',
    { completed: true },
    404,
  );
  await call(student, coursePath, 'PUT', { completed: true });
  await call(student, coursePath, 'PUT', { completed: true });
  detail = await call(student, '/courses/' + course);
  assert.deepEqual(
    detail.lessons.map((x) => x.completed),
    [true, false],
  );
  const courseReport = await report(student, 'self');
  assert.equal(Number(courseReport.courses.find((x) => x.id === course).completed), 1);
  assert(Number(courseReport.courses.find((x) => x.id === course).total) === 2);
  assert.equal((await report(student, String(b))).courses.length, 0);
  await call(student, path + '/courses/' + course + '/lessons/' + lesson2, 'PUT', {
    completed: true,
  });
  await call(student, coursePath, 'PUT', { completed: false });
  assert.deepEqual(
    (await call(student, '/courses/' + course)).lessons.map((x) => x.completed),
    [false, true],
  );
  test('course enrollment-only completion, idempotency, cross-course and family separation');
  // Leave synthetic main-account records for optional browser verification.
  const main = await booking(null, 'completed', -1);
  await save(tutor, main, {
    ...evaluation(7),
    feedback: 'Mẫu nhận xét trong kiểm thử trình duyệt',
  });
  await call(student, path + '/goals', 'POST', { ...g, learner: 'self' }, 201);
  const fixture = {
    main,
    course,
    lesson,
    lesson2,
    guardian,
    tutorId: tid,
    subjectId: sid,
    database: process.env.DB_NAME,
  };
  console.log('BROWSER_FIXTURE ' + JSON.stringify(fixture));
  if (process.env.TC_PROGRESS_FIXTURE)
    writeFileSync(process.env.TC_PROGRESS_FIXTURE, JSON.stringify(fixture));
} finally {
  await db.end();
}
