import { fixtureLogin } from './fixture-login-path.mjs';
// Run only against a disposable local demo database. Creates bookings and simulated payments.
// TC_TRANSFER_TEST=isolated TC_URL=http://127.0.0.1:33921 CHROME=/tmp/chromium node tests/tutor-transfer-browser.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
assert.equal(process.env.TC_TRANSFER_TEST, 'isolated');
const raw = new URL(process.env.TC_URL || '');
assert(
  ['localhost', '127.0.0.1', '[::1]'].includes(raw.hostname) &&
    ['http:', 'https:'].includes(raw.protocol) &&
    raw.pathname === '/' &&
    !raw.search &&
    !raw.hash &&
    !raw.username &&
    !raw.password,
);
const app = raw.origin;
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox'],
});
const browserErrors = [];
const context = async (width) => {
  const c = await browser.newContext({ viewport: { width, height: 900 } }),
    p = await c.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => browserErrors.push(e.message));
  await p.route('**/*', (r) =>
    new URL(r.request().url()).origin === app ? r.continue() : r.abort(),
  );
  return p;
};
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const request = async (p, path, { method = 'GET', data, expected = 200 } = {}) => {
  const response = await p.request.fetch(app + '/api' + path, { method, data });
  assert.equal(response.status(), expected, method + ' ' + path + ' ' + (await response.text()));
  return response.json();
};
const login = (p, email) =>
  request(p, fixtureLogin(email), { method: 'POST', data: { email, password: 'password' } });
async function accepted(student, tutor, delta) {
  const profile = await request(student, '/tutors/1');
  const quote = profile.subjectRates.find((r) => r.subjectId === 1)?.rate || profile.price;
  for (let i = delta; i < delta + 25; i++) {
    const date = dateFormat.format(new Date(Date.now() + i * 86400000));
    const { slots } = await request(student, '/bookings/slots?tutorId=1&date=' + date);
    if (slots.length) {
      const b = await request(student, '/bookings', {
        method: 'POST',
        expected: 201,
        data: {
          tutorId: 1,
          subjectId: 1,
          mode: 'online',
          date,
          time: slots[0],
          expectedPrice: quote,
        },
      });
      const r = await request(tutor, '/bookings/' + b.id, {
        method: 'PATCH',
        data: { action: 'accept' },
      });
      assert.equal(r.status, 'accepted');
      return { id: b.id, quote };
    }
  }
  throw new Error('No accepted fixture slots');
}
try {
  const s = await context(390),
    other = await context(1440),
    t = await context(1440),
    outsider = await context(390);
  await login(s, 'lananh@giasu.local');
  await login(other, 'huy@giasu.local');
  await login(t, 'triet@giasu.local');
  await login(outsider, 'phuc@giasu.local');
  const a = await accepted(s, t, 5),
    b = await accepted(s, t, 15);
  const base = (id) => '/bookings/' + id + '/payment';
  const channel = (id) => base(id) + '/tutor-transfer-demo';
  const post = (page, path, data, expected = 200) =>
    request(page, path, { method: 'POST', data, expected });
  const create = (id) => post(s, base(id), { method: 'tutor-transfer-demo' });
  const ledger = async (id) =>
    (await request(t, '/ledger')).items.find((row) => row.bookingId === id);

  await s.goto(app + '/student/bookings?booking=' + a.id + '&payment=due');
  await s.getByRole('button', { name: 'Chuyển khoản chờ gia sư xác nhận' }).click();
  const form = s.getByRole('form', { name: 'Đối chiếu chuyển khoản thử' });
  await form.waitFor();
  assert.equal(await s.evaluate(() => document.documentElement.scrollWidth), 390);
  const slip = await request(s, base(a.id));
  const payload = {
    action: 'report',
    reference: slip.reference,
    accountCode: slip.transfer.accountCode,
    amount: slip.amount,
  };
  const received = { action: 'received', reference: slip.reference };
  assert.equal(slip.amount, a.quote);
  assert.equal(slip.method, 'tutor-transfer-demo');
  await post(t, channel(a.id) + '/review', received, 409);
  await post(outsider, channel(a.id) + '/review', received, 404);
  await post(s, channel(a.id) + '/review', received, 403);
  await post(t, channel(a.id), payload, 403);
  await post(other, channel(a.id), payload, 404);
  await post(s, base(a.id) + '/demo', { result: 'paid', reference: slip.reference }, 409);
  await form.getByLabel('Số tiền thử (VND)').fill(String(slip.amount + 1));
  await form.getByRole('button', { name: 'Báo đã chuyển (thử nghiệm)' }).click();
  await s.getByRole('alert').filter({ hasText: 'không khớp' }).waitFor();
  await form.getByLabel('Số tiền thử (VND)').fill(String(slip.amount));
  await form.getByRole('button', { name: 'Báo đã chuyển (thử nghiệm)' }).click();
  await s.getByText('Chờ gia sư xác nhận', { exact: true }).waitFor();
  const after = await post(s, channel(a.id), payload);
  assert.equal(after.status, 'pending');
  assert.ok(after.tutorReceipt.reportedAt);
  await post(s, channel(a.id), { action: 'cancel', reference: slip.reference }, 409);
  assert.equal(
    (await request(t, '/payments')).find((x) => x.bookingId === a.id)?.tutorReceipt.canReview,
    true,
  );
  assert.equal(
    (await request(outsider, '/payments')).find((x) => x.bookingId === a.id),
    undefined,
  );
  assert.equal(await ledger(a.id), undefined, 'Not revenue before tutor confirmation');

  await t.goto(app + '/tutor/payments');
  const row = t.getByRole('row').filter({ hasText: '#' + a.id });
  await row.getByRole('button', { name: 'Đã nhận tiền', exact: true }).click();
  await row.getByRole('button', { name: 'Xác nhận ghi nhận' }).click();
  await row.getByText('Gia sư xác nhận (thử nghiệm)', { exact: true }).waitFor();
  const duplicate = await Promise.all([
    post(t, channel(a.id) + '/review', received),
    post(t, channel(a.id) + '/review', received),
  ]);
  assert.ok(duplicate.every((res) => res.status === 'paid'));
  await post(
    t,
    channel(a.id) + '/review',
    { action: 'not-received', reference: slip.reference, reason: 'not-found' },
    409,
  );
  const revenue = await ledger(a.id);
  assert.equal(revenue.initialAmount, slip.amount);
  assert.equal(revenue.state, 'pending');
  assert.equal(revenue.entries.filter((entry) => entry.kind === 'capture').length, 1);
  await s.reload();
  await s.getByText('Gia sư xác nhận (thử nghiệm)', { exact: true }).waitFor();
  const firstNotices = (await request(s, '/notifications')).filter((n) =>
    String(n.text || '').includes('đã xác nhận nhận học phí mô phỏng'),
  );
  assert.equal(firstNotices.length, 1);

  const rejected = await create(b.id);
  assert.notEqual(rejected.reference, slip.reference);
  const reportB = {
    action: 'report',
    reference: rejected.reference,
    accountCode: rejected.transfer.accountCode,
    amount: rejected.amount,
  };
  await post(s, channel(b.id), { ...reportB, accountCode: slip.transfer.accountCode }, 409);
  await post(s, channel(b.id), reportB);
  await t.setViewportSize({ width: 390, height: 900 });
  await t.evaluate(() => localStorage.setItem('tutorconnect.theme', 'dark'));
  await t.goto(app + '/tutor/payments');
  const secondRow = t.getByRole('row').filter({ hasText: '#' + b.id });
  await secondRow.getByRole('button', { name: 'Chưa nhận tiền', exact: true }).click();
  await secondRow.getByLabel('Lý do').selectOption('wrong-amount');
  await secondRow.getByRole('button', { name: 'Xác nhận ghi nhận' }).click();
  await secondRow.getByText('Số tiền không khớp', { exact: true }).waitFor();
  assert.equal(await t.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.equal(await t.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.equal((await request(s, base(b.id))).status, 'failed');
  assert.equal(await ledger(b.id), undefined);
  const retry = await create(b.id);
  assert.notEqual(retry.reference, rejected.reference);
  assert.equal(retry.status, 'pending');
  assert.equal(retry.tutorReceipt.reportedAt, null);
  await post(
    t,
    channel(b.id) + '/review',
    { action: 'received', reference: rejected.reference },
    409,
  );
  await post(s, channel(b.id), { action: 'cancel', reference: retry.reference });
  const old = await post(s, base(b.id), { method: 'transfer-demo' });
  assert.equal(old.method, 'transfer-demo');
  assert.equal(
    (
      await post(s, base(b.id) + '/transfer-demo', {
        result: 'paid',
        reference: old.reference,
        accountCode: old.transfer.accountCode,
        amount: old.amount,
      })
    ).status,
    'paid',
  );
  assert.deepEqual(browserErrors, []);
  console.log(
    'PASS: student report, scoped tutor decision, retries, no double revenue, decline and resend, mobile dark, legacy transfer',
  );
} finally {
  await browser.close();
}
