import { fixtureLogin } from './fixture-login-path.mjs';
// Run only against a disposable local demo database. Creates bookings and simulated payments.
// TC_TRANSFER_TEST=isolated TC_URL=http://127.0.0.1:33921 CHROME=/tmp/chromium node tests/transfer-demo-browser.mjs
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
    o = await context(1440),
    t = await context(1440);
  await login(s, 'lananh@giasu.local');
  await login(o, 'huy@giasu.local');
  await login(t, 'triet@giasu.local');
  const first = await accepted(s, t, 5),
    second = await accepted(s, t, 15);
  const p1 = '/bookings/' + first.id + '/payment',
    p2 = '/bookings/' + second.id + '/payment';
  const view = await request(t, p1);
  assert.equal(view.canPay, false);
  assert.equal(view.blockedReason, 'not-buyer');
  await t.goto(app + '/tutor/bookings?booking=' + first.id + '&payment=1');
  await t
    .getByText(/Chỉ học viên hoặc phụ huynh đứng tên/)
    .first()
    .waitFor();
  assert.equal(await t.getByRole('button', { name: 'Tạo mã chuyển khoản mô phỏng' }).count(), 0);

  await s.goto(app + '/student/payments');
  await s.getByRole('heading', { name: 'Buổi học có thể thanh toán' }).waitFor();
  await s.getByRole('link', { name: 'Thanh toán buổi học #' + first.id }).click();
  await s.getByRole('button', { name: 'Tạo mã chuyển khoản mô phỏng' }).click();
  const form = s.getByRole('form', { name: 'Đối chiếu chuyển khoản thử' });
  await form.waitFor();
  assert.equal(await s.evaluate(() => document.documentElement.scrollWidth), 390);
  assert(!(await s.getByRole('button', { name: 'Mô phỏng thành công' }).count()));
  const firstPay = await request(s, p1),
    same = await request(s, p1, { method: 'POST', data: { method: 'transfer-demo' } });
  assert.equal(firstPay.reference, same.reference);
  assert.equal(firstPay.method, 'transfer-demo');
  assert.equal(firstPay.amount, first.quote);
  const { reference, accountCode, amount } = firstPay.transfer;
  assert.match(accountCode, /^TCDEMO-\d+$/);
  const other = await request(s, p2, { method: 'POST', data: { method: 'transfer-demo' } });
  assert.notEqual(other.transfer.accountCode, accountCode);
  assert.notEqual(other.reference, reference);
  assert.equal((await request(s, p1, { method: 'POST', data: {} })).reference, reference);
  await request(o, p1 + '/transfer-demo', {
    method: 'POST',
    expected: 404,
    data: { result: 'paid', reference, accountCode, amount },
  });
  const readByTutor = await request(t, p1);
  assert.equal(readByTutor.transfer, undefined);
  await request(s, p1 + '/demo', {
    method: 'POST',
    expected: 409,
    data: { result: 'paid', reference },
  });
  await request(s, p1 + '/transfer-demo', {
    method: 'POST',
    expected: 409,
    data: { result: 'paid', reference, accountCode: other.transfer.accountCode, amount },
  });
  await request(s, p2 + '/transfer-demo', {
    method: 'POST',
    expected: 409,
    data: { result: 'paid', reference, accountCode, amount },
  });
  await form.getByLabel('Số tiền thử (VND)').fill(String(amount + 1000));
  await form.getByRole('button', { name: 'Đối chiếu mô phỏng' }).click();
  await s.getByRole('alert').filter({ hasText: 'không khớp' }).waitFor();
  assert.equal((await request(s, p1)).status, 'pending');
  await form.getByLabel('Số tiền thử (VND)').fill(String(amount));
  await form.getByRole('button', { name: 'Đối chiếu mô phỏng' }).click();
  await s.getByRole('status').filter({ hasText: 'Đã thanh toán thử' }).waitFor();
  assert.equal(
    (
      await request(s, p1 + '/transfer-demo', {
        method: 'POST',
        data: { result: 'paid', reference, accountCode, amount },
      })
    ).status,
    'paid',
  );
  assert.equal((await request(s, p1, { method: 'POST', data: {} })).status, 'paid');
  const cancelled = await request(s, p2 + '/transfer-demo', {
    method: 'POST',
    data: { result: 'cancelled', reference: other.reference },
  });
  assert.equal(cancelled.status, 'cancelled');
  const ordinary = await request(s, p2, { method: 'POST', data: {} });
  assert.equal(ordinary.method, 'demo');
  assert.notEqual(ordinary.reference, other.reference);
  const stale = await request(s, p2 + '/transfer-demo', {
    method: 'POST',
    data: { result: 'paid', ...other.transfer, currency: undefined },
  });
  assert.equal(stale.reference, ordinary.reference);
  assert.equal(stale.status, 'pending');
  assert.equal(
    (
      await request(s, p2 + '/demo', {
        method: 'POST',
        data: { result: 'paid', reference: ordinary.reference },
      })
    ).status,
    'paid',
  );
  const history = await request(s, '/payments');
  assert.equal(history.find((x) => x.bookingId === first.id).method, 'transfer-demo');
  await s.goto(app + '/student/payments');
  await s.getByText('Chuyển khoản mô phỏng', { exact: true }).waitFor();
  assert.deepEqual(browserErrors, []);
  console.log(
    'PASS booking transfer UI/API: payable entry, unique demo codes, immutable quote, wrong/cross-owner denial, dedupe, cancellation, regular demo and history (390/1440).',
  );
} finally {
  await browser.close();
}
