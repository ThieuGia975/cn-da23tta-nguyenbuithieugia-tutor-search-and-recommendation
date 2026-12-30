// Only for a dedicated synthetic fixture database; do not run against user data.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fixtureLogin } from './fixture-login-path.mjs';
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.match(process.env.DB_NAME || '', /^tc23_\d+_\d+$/);
assert.equal(process.env.DB_HOST, '127.0.0.1');
const base = new URL(process.env.TC_URL);
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) &&
    base.pathname === '/' &&
    !base.username &&
    !base.password &&
    !base.search &&
    !base.hash,
);
const { db, write, one } = await import('../backend/dist/db.js');
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const errors = [];
async function newPage(width = 390) {
  const ctx = await browser.newContext({
    viewport: { width, height: 850 },
    serviceWorkers: 'block',
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) =>
    new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort(),
  );
  return p;
}
async function req(page, path, method = 'GET', data, status = 200) {
  const res = await page.request.fetch(base.origin + '/api' + path, { method, data });
  assert.equal(res.status(), status, [method, path, await res.text()].join(' '));
  return res.json();
}
async function login(name) {
  const p = await newPage();
  const email = name + '@giasu.local';
  await req(p, fixtureLogin(email), 'POST', { email, password: 'password' });
  return p;
}
const pref = '/preferences/recommendations';
const options = (p, collaborativeEnabled) =>
  req(p, pref, 'PUT', { focus: 'none', historyEnabled: true, collaborativeEnabled });
const favorite = (p, id, add = true) => req(p, '/favorites/' + id, add ? 'PUT' : 'DELETE');
const criteria = {
  subjectIds: [1],
  mode: 'online',
  budget: 200000,
  must: ['subject', 'mode', 'budget'],
};
const recommend = (p, override = {}) => req(p, '/recommend', 'POST', { ...criteria, ...override });
const status = (r) => r.personalization.collaborativeStatus;
const hasCommunity = (r, id) =>
  !!r.items.find((t) => t.id === id)?.contextReasons?.some((x) => x.includes('cùng quan tâm'));
const rank = (r, id) => r.items.findIndex((x) => x.id === id);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  // 1 anchor; 3 and 11 tie on the content features under these exact criteria.
  await write(
    'UPDATE tutors SET AvgRating=4,ReviewCount=0,ExperienceYears=5 WHERE TutorID IN (3,11)',
  );
  const student = await login('huy'),
    first = await login('lananh'),
    second = await login('duyen'),
    third = await login('han');
  const ignored = await login('sang'),
    guest = await newPage();
  await favorite(student, 3, false);
  await favorite(student, 1);
  const off = await recommend(student);
  assert.equal(status(off), 'off');
  assert.equal(off.items.find((t) => t.id === 3).score, off.items.find((t) => t.id === 11).score);
  assert.ok(rank(off, 3) >= 0 && rank(off, 3) < rank(off, 11));
  const initial = await req(student, pref);
  assert.equal(initial.collaborativeEnabled, false);
  await req(
    student,
    pref,
    'PUT',
    { focus: 'none', historyEnabled: false, collaborativeEnabled: true },
    400,
  );

  await student.goto(base.origin + '/recommend');
  const settings = student.getByText('Sở thích và hồ sơ tương tự', { exact: true });
  await settings.click();
  await student
    .getByRole('checkbox', { name: 'Dùng hồ sơ đã lưu và lịch sử xem để gợi ý hồ sơ tương tự' })
    .check();
  await student.getByRole('checkbox', { name: 'Bật lọc cộng tác' }).check();
  await student.getByRole('button', { name: 'Lưu sở thích' }).click();
  await student.getByText('Đã bật lọc cộng tác cho tài khoản này.', { exact: true }).waitFor();

  // Without prior opt in, old saves and a non-consenting peer do not contribute.
  await favorite(third, 1);
  await favorite(third, 11);
  for (const p of [first, second, third]) await options(p, true);
  await delay(1150);
  for (const p of [first, second, ignored])
    for (const id of [1, 11, 2, 12]) {
      if (id === 12) continue; // pending tutor; will only appear in direct fixture rows below
      await favorite(p, id, false);
      await favorite(p, id);
    }
  let r = await recommend(student);
  assert.equal(status(r), 'insufficient');
  assert.deepEqual(
    r.items.map((x) => x.id),
    off.items.map((x) => x.id),
  );
  for (const id of [1, 11, 2]) {
    await favorite(third, id, false);
    await favorite(third, id);
  }
  const exactThird = (await one("SELECT UserID id FROM users WHERE Email='han@giasu.local'")).id;
  // Even if historical interaction rows refer to a now-pending tutor, it cannot enter the candidate set.
  for (const name of ['lananh', 'duyen', 'han']) {
    await write(
      'INSERT INTO favorites(UserID,TutorID,CreatedAt) SELECT UserID,12,NOW() FROM users WHERE Email=?',
      [name + '@giasu.local'],
    );
  }
  const on = await recommend(student);
  assert.equal(status(on), 'applied');
  assert.ok(hasCommunity(on, 11));
  assert.ok(
    rank(on, 11) < rank(on, 3),
    'Peer interactions must actually change order over a tied content candidate',
  );
  assert.equal(on.items.find((t) => t.id === 11).score, off.items.find((t) => t.id === 11).score);
  assert.ok(
    on.items.every(
      (x) => x.id !== 2 && x.id !== 12 && x.price <= 200000 && x.subjectIds.includes(1),
    ),
  );
  assert.ok(on.items.every((x) => !('rankContext' in x) && !('anchorId' in x) && !('shared' in x)));
  const explain = on.items.find((t) => t.id === 11).rankExplanation;
  assert.ok(explain.collaborativeBonus > 0 && explain.collaborativeBonus <= 8);
  assert.equal(explain.adjusted, explain.base + explain.collaborativeBonus);
  await req(student, '/fit/consent', 'PUT', { enabled: true });
  const ablation = await recommend(student, { rankingMode: 'criteria' });
  assert.ok(ablation.items.every((t) => !t.fitToken));
  assert.equal(ablation.rankingMode, 'criteria');
  assert.equal(ablation.personalization.collaborativeStatus, 'off');
  assert.deepEqual(
    ablation.items.map((t) => t.id),
    off.items.map((t) => t.id),
  );
  assert.ok(
    ablation.items.every(
      (t) =>
        !t.rankExplanation.historyBonus &&
        !t.rankExplanation.collaborativeBonus &&
        !t.rankExplanation.feedbackPenalty,
    ),
  );
  assert.equal((await req(student, pref)).collaborativeEnabled, true);
  await req(student, '/fit/feedback/11', 'PUT', { reason: 'style' });
  const withFeedback = await recommend(student);
  assert.ok(withFeedback.items.every((t) => t.fitToken));
  assert.equal(withFeedback.items.find((t) => t.id === 11).rankExplanation.feedbackPenalty, 15);
  const withoutFeedback = await recommend(student, { rankingMode: 'criteria' });
  assert.equal(withoutFeedback.items.find((t) => t.id === 11).rankExplanation.feedbackPenalty, 0);
  await req(student, '/fit/feedback/11', 'DELETE');
  await req(student, '/fit/consent', 'PUT', { enabled: false });
  await req(student, '/recommend', 'POST', { rankingMode: 'invalid' }, 400);
  console.log(
    'PASS v4.9 API: rank trace, per-request criteria-only, saved opt-in retained, feedback isolation, validation',
  );
  const tighter = await recommend(student, { budget: 150000 });
  assert.ok(!tighter.items.some((x) => x.id === 11));
  assert.equal(status(await recommend(guest)), 'off');

  // Exercise the full browser result/no horizontal overflow.
  const response = student.waitForResponse(
    (r) => r.url().endsWith('/api/recommend') && r.request().method() === 'POST',
  );
  await student.getByRole('button', { name: 'Gợi ý gia sư cho tôi' }).click();
  assert.equal((await response).status(), 200);
  await student.getByTestId('collaborative-applied').waitFor();
  await student.getByTestId('rank-explanation').first().locator('summary').click();
  assert.ok(await student.getByText('Điểm sắp xếp', { exact: true }).first().isVisible());
  if (process.env.TC_V49_SCREEN)
    await student.screenshot({
      path: process.env.TC_V49_SCREEN,
      fullPage: true,
      animations: 'disabled',
    });
  await student.getByLabel('Cách xếp hạng').selectOption('criteria');
  await student.getByRole('button', { name: 'Gợi ý gia sư cho tôi' }).click();
  await student.getByTestId('criteria-only').waitFor();
  assert.equal(await student.getByTestId('collaborative-applied').count(), 0);
  console.log('PASS v4.9 browser: rank explanation and criteria-only switch');

  assert.equal(await student.evaluate(() => document.documentElement.scrollWidth), 390);

  // Withdrawal is effective on next ranking and does not erase favorites.
  await options(third, false);
  assert.equal(status(await recommend(student)), 'insufficient');
  assert.ok((await req(third, '/favorites')).some((t) => t.id === 11));
  // Re-opt-in does not reuse prior saves (and repeated views from the same day cannot substitute).
  await options(third, true);
  assert.equal(status(await recommend(student)), 'insufficient');
  await write(
    'UPDATE recommendation_collaboration SET OptedUtcDay=UTC_DATE()-INTERVAL 6 DAY WHERE UserID=?',
    [exactThird],
  );
  for (const id of [1, 11]) {
    await write(
      'INSERT INTO recommendation_history(UserID,TutorID,ViewDay) VALUES (?,?,UTC_DATE()-INTERVAL 2 DAY)',
      [exactThird, id],
    );
  }
  assert.equal(status(await recommend(student)), 'insufficient');
  for (const id of [1, 11]) {
    await write(
      'INSERT INTO recommendation_history(UserID,TutorID,ViewDay) VALUES (?,?,UTC_DATE()-INTERVAL 1 DAY)',
      [exactThird, id],
    );
  }
  assert.equal(status(await recommend(student)), 'applied');
  await req(third, pref + '/views', 'DELETE');
  assert.equal(status(await recommend(student)), 'insufficient');
  await favorite(student, 1, false);
  assert.equal(status(await recommend(student)), 'need-anchor');
  assert.deepEqual(errors, []);
  console.log(
    'PASS real API + browser: default off; threshold; old/non-opt-in excluded; rank changes; strict filters; revoke, two-day views, clearing, cold start, mobile.',
  );
} finally {
  await browser.close();
  await db.end();
}
