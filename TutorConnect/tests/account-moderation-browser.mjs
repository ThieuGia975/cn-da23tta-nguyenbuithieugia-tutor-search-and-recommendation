import { fixtureLogin } from './fixture-login-path.mjs';
// Tests real UI against a disposable LOCAL TutorConnect demo database.
// Writes reports and a test sanction/appeal. NEVER run against real accounts or an existing database.
// Install test tooling at repo root: npm install --no-save --package-lock=false playwright
// Install Chromium with npx playwright install chromium or set CHROME to a local executable.
// Set TC_URL to http://127.0.0.1:PORT, TC_RUN_ISOLATED=1; optionally TC_SCREENSHOTS to a local folder.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const target = new URL(process.env.TC_URL || 'http://127.0.0.1:33921');
assert.ok(
  ['http:', 'https:'].includes(target.protocol) &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) &&
    target.pathname === '/' &&
    !target.username &&
    !target.password &&
    !target.search &&
    !target.hash,
  'TC_URL must be the origin of a local application.',
);
assert.equal(
  process.env.TC_RUN_ISOLATED,
  '1',
  'This test changes synthetic accounts: set TC_RUN_ISOLATED=1 only for a fresh, disposable demo database.',
);
const base = target.origin;
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const b = await chromium.launch({
  args: ['--disable-dev-shm-usage', '--disable-gpu'],
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
});
const shots = process.env.TC_SCREENSHOTS;
async function capture(p, name) {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await p.screenshot({ path: resolve(shots, name + '.png') });
}
async function noOverflow(p, width) {
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
}
let errors = [];
async function ctx(width) {
  const page = await b.newPage({ viewport: { width, height: 950 } });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (r) =>
    new URL(r.request().url()).origin === base ? r.continue() : r.abort(),
  );
  return page;
}
async function login(p, email) {
  const r = await p.request.post(
    base + (fixtureLogin(email) === '/login/admin' ? '/admin-api' : '/api') + fixtureLogin(email),
    { data: { email, password: 'password' } },
  );
  assert.equal(r.status(), 200);
  return r.json();
}
async function handle(p, name, reason, text) {
  await p.getByRole('button', { name, exact: true }).click();
  const d = p.getByRole('dialog', { name });
  await d.getByLabel('Lý do').selectOption(reason);
  await d.getByLabel('Mô tả sự việc').fill(text);
  const done = p.waitForResponse(
    (r) => r.url().endsWith('/report') && r.request().method() === 'POST',
  );
  await d.getByRole('button', { name: 'Gửi báo cáo', exact: true }).click();
  const res = await done;
  assert.equal(res.status(), 201);
  await d.getByText(/Đã gửi báo cáo đến/).waitFor();
  await d.getByRole('button', { name: 'Xong' }).click();
  return (await res.json()).id;
}
try {
  const s = await ctx(390),
    t = await ctx(390),
    a = await ctx(1440);
  await login(s, 'lananh@giasu.local');
  await login(t, 'phuc@giasu.local');
  await login(a, 'admin@giasu.local');
  await t.goto(base + '/tutors/3');
  await t.getByRole('heading', { name: 'Lê Hoàng Phúc' }).waitFor();
  assert.equal(await t.getByRole('button', { name: 'Báo cáo hồ sơ' }).count(), 0);
  await s.goto(base + '/tutors/3');
  const profileId = await handle(
    s,
    'Báo cáo hồ sơ',
    'fake_credentials',
    'Kiểm thử tổng hợp báo cáo minh chứng hồ sơ.',
  );
  assert.ok(profileId > 0);
  const cr = await s.request.post(base + '/api/conversations', { data: { tutorId: 3 } });
  assert.ok(cr.ok(), await cr.text());
  const { id } = await cr.json();
  for (const [p, text] of [
    [s, 'Tin mẫu của học viên'],
    [t, 'Bằng chứng văn bản tổng hợp'],
  ]) {
    const r = await p.request.post(base + '/api/conversations/' + id + '/messages', {
      data: { text },
    });
    assert.ok(r.ok(), await r.text());
  }
  await s.goto(base + '/student/messages?tab=direct&chat=' + id);
  const log = s.getByRole('log', { name: 'Lịch sử tin nhắn' });
  await log.getByText('Tin mẫu của học viên').waitFor();
  await log.getByText('Bằng chứng văn bản tổng hợp').waitFor();
  assert.equal(await log.getByRole('button', { name: 'Báo cáo tin nhắn' }).count(), 1);
  const reportId = await handle(
    s,
    'Báo cáo tin nhắn',
    'fraud',
    'Báo cáo tin nhắn tổng hợp để xác minh quy trình.',
  );
  await a.goto(base + '/admin/trust?report=' + reportId);
  const card = a.locator('#tc-trust-case-' + reportId);
  await card.getByText(/Bằng chứng · Tin nhắn/).click();
  await card.getByText('Bằng chứng văn bản tổng hợp').waitFor();
  await noOverflow(a, 1440);
  await capture(a, 'admin-report-evidence');
  assert.equal(await card.getByText('Tin mẫu của học viên').count(), 0);
  await card.getByLabel('Quyết định').selectOption('resolved');
  await card.getByLabel('Biện pháp').selectOption('suspend');
  await card.getByLabel('Thời hạn', { exact: true }).selectOption('3');
  await card.getByLabel(/Ghi chú nội bộ/).fill('Lý do nội bộ cho bộ kiểm thử.');
  await card.getByLabel(/Lý do thông báo cho tài khoản/).fill('Kiểm thử biện pháp khóa tạm thời.');
  const save = card.getByRole('button', { name: 'Lưu quyết định' });
  assert.equal(await save.isDisabled(), true);
  await card.getByRole('checkbox', { name: /Tôi xác nhận áp dụng/ }).check();
  const decision = a.waitForResponse(
    (r) => r.url().endsWith('/admin/trust/' + reportId) && r.request().method() === 'PATCH',
  );
  await save.click();
  assert.equal((await decision).status(), 200);
  await a.goto(base + '/admin/users');
  await a.getByRole('searchbox', { name: 'Tìm người dùng' }).fill('phuc@giasu.local');
  await a.getByRole('link', { name: 'Xem hồ sơ xử lý' }).click();
  await a.waitForURL('**/admin/trust?report=' + reportId);
  await card.waitFor();
  const locked = await ctx(390);
  await locked.goto(base + '/login/tutor');
  await locked.getByLabel('Email').fill('phuc@giasu.local');
  await locked.locator('#tc-auth-password').fill('password');
  await locked.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await locked.getByRole('heading', { name: 'Tài khoản đang bị giới hạn' }).waitFor();
  await locked.getByRole('button', { name: 'Viết khiếu nại' }).click();
  await locked
    .getByLabel('Nội dung khiếu nại')
    .fill('Yêu cầu xem xét lại quyết định dữ liệu tổng hợp.');
  await locked.getByRole('button', { name: 'Gửi khiếu nại' }).click();
  await locked.getByText(/Đang chờ xem xét/).waitFor();
  await noOverflow(locked, 390);
  await capture(locked, 'account-appeal-pending');
  assert.equal(await locked.locator('#tc-auth-password').inputValue(), '');
  await a.getByRole('button', { name: 'Khiếu nại', exact: true }).click();
  const queue = a
    .locator('.tc-trust-grid section')
    .filter({ has: a.getByRole('heading', { name: new RegExp('Báo cáo #' + reportId + '$') }) });
  await queue.getByLabel('Kết quả khiếu nại').selectOption('accepted');
  await queue
    .getByLabel(/Phản hồi cho người khiếu nại/)
    .fill('Đã xem xét và chấp nhận khiếu nại tổng hợp.');
  await queue.getByRole('checkbox', { name: /Tôi xác nhận đã xem xét/ }).check();
  await queue.getByRole('button', { name: 'Lưu kết quả khiếu nại' }).click();
  await queue.getByText('Đã chấp nhận', { exact: true }).waitFor();
  await locked.locator('#tc-auth-password').fill('password');
  await locked.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await locked.waitForURL('**/tutor');
  assert.deepEqual(errors, []);
  console.log(
    'PASS real UI: self-report hidden, profile and exact-message reports, scoped evidence, confirmed lock, users deep link, login 423, appeal accepted and login restored (390/1440)',
  );
} finally {
  await b.close();
}
