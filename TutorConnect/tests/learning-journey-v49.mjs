import assert from 'node:assert/strict';
import { fixtureLogin } from './fixture-login-path.mjs';
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.match(process.env.DB_NAME || '', /^tc23_\d+_\d+$/);
assert.equal(process.env.DB_HOST, '127.0.0.1');
const url = new URL(process.env.TC_URL);
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname === '/');
const { db, write } = await import('../backend/dist/db.js');
const context = () => ({ cookie: '' });
async function req(c, path, method = 'GET', body, expected = 200) {
  const res = await fetch(url.origin + '/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(c.cookie ? { Cookie: c.cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  assert.equal(res.status, expected, JSON.stringify({ path, status: res.status, data }));
  const cookie = res.headers.getSetCookie().find((x) => x.startsWith('tc_session='));
  if (cookie) c.cookie = cookie.split(';')[0];
  return data;
}
async function login(name) {
  const c = context();
  await req(c, fixtureLogin(name), 'POST', { email: name + '@giasu.local', password: 'password' });
  return c;
}
const day = (delta) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + delta * 86400000));
try {
  const s = await login('lananh'),
    t = await login('triet'),
    o = await login('huy');
  const result = await req(s, '/recommend', 'POST', {
    subjectIds: [1],
    mode: 'online',
    must: ['subject', 'mode'],
    rankingMode: 'criteria',
  });
  const tutor = result.items.find((x) => x.id === 1);
  assert.ok(tutor && tutor.rankExplanation);
  const rate = tutor.subjectRates.find((x) => x.subjectId === 1)?.rate || tutor.price;
  let id;
  for (let i = 3; i < 24; i++) {
    const date = day(i);
    const { slots } = await req(s, '/bookings/slots?tutorId=1&date=' + date);
    if (slots.length) {
      const created = await req(
        s,
        '/bookings',
        'POST',
        { tutorId: 1, subjectId: 1, mode: 'online', date, time: slots[0], expectedPrice: rate },
        201,
      );
      id = created.id;
      break;
    }
  }
  assert.ok(id);
  assert.equal((await req(t, '/bookings/' + id, 'PATCH', { action: 'accept' })).status, 'accepted');
  await req(t, '/bookings/' + id, 'PATCH', { action: 'complete' }, 409);
  const path = '/bookings/' + id + '/payment',
    channel = path + '/tutor-transfer-demo';
  const slip = await req(s, path, 'POST', { method: 'tutor-transfer-demo' });
  assert.equal(slip.amount, rate);
  const report = {
    action: 'report',
    reference: slip.reference,
    accountCode: slip.transfer.accountCode,
    amount: slip.amount,
  };
  await req(o, channel, 'POST', report, 404);
  await req(s, channel, 'POST', { ...report, amount: slip.amount + 1 }, 409);
  await req(t, channel + '/review', 'POST', { action: 'received', reference: slip.reference }, 409);
  assert.equal((await req(s, channel, 'POST', report)).status, 'pending');
  assert.equal(
    (await req(t, channel + '/review', 'POST', { action: 'received', reference: slip.reference }))
      .status,
    'paid',
  );
  const ledger = (await req(t, '/ledger')).items.find((x) => x.bookingId === id);
  assert.equal(ledger.initialAmount, slip.amount);
  assert.equal(ledger.entries.filter((e) => e.kind === 'capture').length, 1);
  console.log(
    'PASS journey: recommended tutor → real HTTP booking → acceptance → exact simulated transfer → tutor confirmation → ledger',
  );
  // Only fixture clock advancement: keep booking identity and payment intact.
  await write("UPDATE tutor_requests SET LessonDate=?,LessonTime='08:00:00' WHERE RequestID=?", [
    day(-24),
    id,
  ]);
  assert.equal(
    (await req(t, '/bookings/' + id, 'PATCH', { action: 'complete' })).status,
    'completed',
  );
  const mark = {
    assessmentTitle: 'Kiểm tra sau buổi học',
    score: 8.5,
    comprehension: 4,
    participation: 4,
    punctuality: 'on_time',
    feedback: 'Kết quả từ tình huống kiểm thử',
  };
  await req(t, '/bookings/' + id + '/journal', 'PUT', {
    covered: 'Ôn tập Toán',
    improve: 'Giải bài có lời văn',
    nextGoal: 'Luyện thêm',
    homeworkTitle: 'Bài tập 1',
    homeworkDue: day(3),
  });
  await req(s, '/bookings/' + id + '/journal/homework', 'PATCH', { status: 'submitted' });
  await req(t, '/bookings/' + id + '/journal/homework', 'PATCH', { status: 'done' });
  await req(t, '/learning-progress/results/' + id, 'PUT', mark);
  const progress = await req(s, '/learning-progress?bookingId=' + id);
  assert.ok(progress.sessions.some((x) => x.id === id && x.score === 8.5));
  await req(o, '/learning-progress?bookingId=' + id, 'GET', undefined, 404);
  assert.equal(
    (
      await req(s, '/bookings/' + id + '/review', 'POST', {
        rating: 5,
        comment: 'Kiểm thử toàn trình',
      })
    ).ok,
    true,
  );
  await req(s, '/bookings/' + id + '/review', 'POST', { rating: 5 }, 409);
  console.log(
    'PASS journey: fixture time advanced → completed via API → journal and homework → assessment visible only to learner → unique review',
  );
} finally {
  await db.end();
}
