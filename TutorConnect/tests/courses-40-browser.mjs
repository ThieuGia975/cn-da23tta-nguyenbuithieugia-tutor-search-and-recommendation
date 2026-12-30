import { fixtureLogin } from './fixture-login-path.mjs';
// Test only on isolated demo data. Requires Playwright with a local Chromium.
import { createRequire } from 'node:module';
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
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const title = 'Chương trình Toán kiểm thử trên web',
  privateText = 'Nội dung bí mật chỉ hiện sau đăng ký';
const errors = [];
async function open(width, user) {
  const p = await b.newPage({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) =>
    new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort(),
  );
  if (user) {
    const res = await p.request.post(
      base.origin +
        (fixtureLogin(user) === '/login/admin' ? '/admin-api' : '/api') +
        fixtureLogin(user),
      { data: { email: user + '@giasu.local', password: 'password' } },
    );
    assert.equal(res.status(), 200);
  }
  return p;
}
const go = (p, s) => p.goto(base.origin + s);
async function uiButton(p, s) {
  await p.getByRole('button', { name: s, exact: true }).click();
}
try {
  const t = await open(390, 'phuc'),
    a = await open(1440, 'admin'),
    s = await open(390, 'lananh');
  await go(t, '/tutor/courses');
  await uiButton(t, 'Tạo khóa học');
  await t.getByLabel('Tên khóa học').fill(title);
  await t.getByLabel('Học phí cả khóa (VND)').fill('250000');
  await t
    .getByLabel('Mô tả khóa học')
    .fill('Một chương trình luyện tập bài bản dành cho học sinh.');
  await t.getByLabel('Tiêu đề bài 1').fill('Bài học thử');
  await t.getByLabel('Nội dung bài 1').fill('Giới thiệu chương trình.');
  await t.getByLabel('Cho xem miễn phí trước khi đăng ký').check();
  await uiButton(t, 'Thêm bài học');
  await t.getByLabel('Tiêu đề bài 2').fill('Bài thực hành chính');
  await t.getByLabel('Nội dung bài 2').fill(privateText);
  await uiButton(t, 'Lưu bản nháp');
  await t.getByRole('heading', { name: title }).waitFor();
  await uiButton(t, 'Gửi duyệt');
  await t.getByText('Chờ duyệt', { exact: true }).waitFor();
  const list = await (await t.request.get(base.origin + '/api/tutor/courses')).json();
  const id = list.items.find((x) => x.title === title).id;
  await go(a, '/admin/courses');
  await a
    .getByRole('heading', { name: title, exact: true })
    .locator('xpath=ancestor::section[1]')
    .getByRole('button', { name: 'Xem và thẩm định' })
    .click();
  await uiButton(a, 'Lưu quyết định');
  await a
    .getByText(/Đã lưu thay đổi|Đang mở/)
    .first()
    .waitFor();
  await go(s, '/courses/' + id);
  await s.getByRole('heading', { name: title }).waitFor();
  assert.equal(await s.getByText(privateText).count(), 0);
  await uiButton(s, 'Tạo giao dịch thử');
  await s.getByLabel('Nhập mã tài khoản chuyển thử').waitFor();
  const invoice = await (await s.request.get(base.origin + '/api/courses/' + id)).json();
  await s.getByLabel('Nhập mã tài khoản chuyển thử').fill(invoice.order.accountCode);
  await s.getByLabel('Nhập số tiền chuyển thử (VND)').fill('249999');
  await uiButton(s, 'Xác nhận thanh toán thử');
  await s
    .getByRole('alert')
    .filter({ hasText: /phải khớp/ })
    .waitFor();
  await s.getByLabel('Nhập số tiền chuyển thử (VND)').fill('250000');
  await uiButton(s, 'Xác nhận thanh toán thử');
  await s.getByText(/Đã đăng ký · học phí mô phỏng/).waitFor();
  await s.getByText('Bài thực hành chính', { exact: true }).click();
  await s.getByText(privateText, { exact: true }).waitFor();
  assert.equal(await s.evaluate(() => document.documentElement.scrollWidth), 390);
  await go(s, '/student/courses');
  await s.getByRole('heading', { name: title }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'PASS browser: tutor creates ordered course, admin approves, locked content remains hidden until exact simulated transfer; enrolled course visible on mobile.',
  );
} finally {
  await b.close();
}
