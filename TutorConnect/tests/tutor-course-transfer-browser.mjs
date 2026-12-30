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
  const outside = await open(390, 'triet');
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
  const detail = async () => await (await s.request.get(base.origin + '/api/courses/' + id)).json();
  const create = async () => {
    await s.getByLabel('Phương thức thanh toán').selectOption('tutor-transfer-demo');
    await uiButton(s, 'Tạo giao dịch thử');
    await s.getByLabel('Nhập mã tài khoản chuyển thử').waitFor();
    return (await detail()).order;
  };
  const file = async (order, amount) => {
    await s.getByLabel('Nhập mã tài khoản chuyển thử').fill(order.accountCode);
    await s.getByLabel('Nhập số tiền chuyển thử (VND)').fill(String(amount));
    await uiButton(s, 'Báo đã chuyển (thử nghiệm)');
  };
  const draft = await create();
  assert.equal(draft.method, 'tutor-transfer-demo');
  const decide = base.origin + '/api/tutor/courses/' + id + '/checkout/review-transfer';
  const confirm = (reference) => ({ data: { action: 'received', reference } });
  assert.equal((await t.request.post(decide, confirm(draft.reference))).status(), 404);
  assert.equal((await outside.request.post(decide, confirm(draft.reference))).status(), 404);
  assert.ok(
    [400, 422].includes(
      (
        await s.request.post(base.origin + '/api/courses/' + id + '/checkout/confirm-demo', {
          data: { reference: draft.reference },
        })
      ).status(),
    ),
  );
  await file(draft, 249999);
  await s.getByRole('alert').filter({ hasText: 'không khớp' }).waitFor();
  await file(draft, 250000);
  await s.getByRole('heading', { name: 'Chờ gia sư xác nhận' }).waitFor();
  assert.equal((await detail()).lessons[1].body, null);
  assert.equal((await detail()).enrollment, null);
  await go(t, '/tutor/payments');
  const region = t.getByRole('region', { name: 'Bảng phiếu chuyển khoản khóa học' });
  const row = (ref) => region.getByRole('row').filter({ hasText: ref });
  await row(draft.reference).getByRole('button', { name: 'Chưa nhận tiền', exact: true }).click();
  await row(draft.reference).getByLabel('Lý do').selectOption('wrong-reference');
  await row(draft.reference).getByRole('button', { name: 'Xác nhận ghi nhận' }).click();
  await row(draft.reference).getByText('Nội dung chuyển không khớp', { exact: true }).waitFor();
  await uiButton(s, 'Cập nhật trạng thái');
  await s.getByText(/Gia sư báo chưa nhận: Nội dung chuyển không khớp/).waitFor();
  const second = await create();
  assert.notEqual(second.reference, draft.reference);
  await file(second, 250000);
  await s.getByRole('heading', { name: 'Chờ gia sư xác nhận' }).waitFor();
  await t.reload();
  await row(second.reference).getByRole('button', { name: 'Đã nhận tiền', exact: true }).click();
  await row(second.reference).getByRole('button', { name: 'Xác nhận ghi nhận' }).click();
  await row(second.reference).getByText('Gia sư xác nhận (thử nghiệm)', { exact: true }).waitFor();
  assert.equal(await t.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.equal((await t.request.post(decide, confirm(second.reference))).status(), 200);
  assert.equal((await t.request.post(decide, confirm(draft.reference))).status(), 409);
  await uiButton(s, 'Cập nhật trạng thái');
  await s.getByText(/Đã đăng ký · học phí mô phỏng/).waitFor();
  await s.getByText('Bài thực hành chính', { exact: true }).click();
  await s.getByText(privateText, { exact: true }).waitFor();
  assert.equal(await s.evaluate(() => document.documentElement.scrollWidth), 390);
  await go(s, '/student/courses');
  await s.getByRole('heading', { name: title }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'PASS browser: tutor creates ordered course, admin approves, manual transfer remains locked before tutor confirmation; decline, retry and unlock on mobile.',
  );
} finally {
  await b.close();
}
