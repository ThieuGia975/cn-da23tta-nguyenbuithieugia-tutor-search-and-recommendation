import { fixtureLogin } from './fixture-login-path.mjs';
// Local seed only; creates disposable group data. Run on an isolated demo database.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const base = new URL(process.env.TC_URL);
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) &&
    base.pathname === '/' &&
    !base.username &&
    !base.password &&
    !base.search &&
    !base.hash,
);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const errors = [];
async function login(email, width) {
  const p = await browser.newPage({ viewport: { width, height: 910 } });
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) =>
    new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort(),
  );
  await status(
    await p.request.post(
      base.origin +
        (fixtureLogin(email) === '/login/admin' ? '/admin-api' : '/api') +
        fixtureLogin(email),
      { data: { email, password: 'password' } },
    ),
    200,
  );
  return p;
}
const go = (p, path) => p.goto(base.origin + path);
const call = (p, path, method = 'GET', data) =>
  p.request.fetch(base.origin + '/api' + path, { method, data });
async function status(r, expected) {
  assert.equal(r.status(), expected, await r.text());
  return r;
}
let t, s, x, a;
try {
  t = await login('triet@giasu.local', 1440);
  s = await login('lananh@giasu.local', 390);
  x = await login('sang@giasu.local', 390);
  a = await login('admin@giasu.local', 1440);
  const { subjects } = await (await status(await call(t, '/study-groups/options'), 200)).json();
  assert.ok(subjects.length);
  await go(t, '/tutor/study-groups');
  await t.getByRole('button', { name: 'Tạo nhóm học', exact: true }).click();
  await t.getByLabel('Tên nhóm').fill('Nhóm toán kiểm thử');
  await t.getByLabel('Môn của gia sư').selectOption(String(subjects[0].id));
  await t.getByRole('button', { name: 'Tạo nhóm', exact: true }).click();
  await t.getByRole('heading', { name: 'Nhóm toán kiểm thử' }).waitFor();
  const gid = Number(new URL(t.url()).searchParams.get('group'));
  assert.ok(gid);
  const path = '/study-groups/' + gid;
  await status(await call(x, path), 404);
  await t.getByLabel('Email chính xác của học viên').fill('lananh@giasu.local');
  await t.getByRole('button', { name: 'Gửi lời mời' }).click();
  await t.getByText('Đã xử lý lời mời.').waitFor();
  await status(await call(s, path), 404);
  await go(s, '/student/study-groups?group=' + gid);
  await s.getByRole('heading', { name: 'Lời mời vào nhóm' }).waitFor();
  await s.getByRole('button', { name: 'Chấp nhận', exact: true }).click();
  await s.getByText('Đang kết nối trực tiếp', { exact: true }).waitFor();
  await t
    .getByRole('textbox', { name: 'Tin nhắn', exact: true })
    .fill('Mẫu trao đổi một không cần kiểm duyệt');
  await t.getByRole('button', { name: 'Gửi tin nhắn' }).click();
  await s
    .getByText('Mẫu trao đổi một không cần kiểm duyệt', { exact: true })
    .waitFor({ timeout: 5000 });
  await t
    .getByRole('textbox', { name: 'Tin nhắn', exact: true })
    .fill('Mẫu trao đổi hai cần kiểm duyệt');
  await t.getByRole('button', { name: 'Gửi tin nhắn' }).click();
  const entry = s.getByRole('article').filter({ hasText: 'Mẫu trao đổi hai cần kiểm duyệt' });
  await entry.getByRole('button', { name: 'Báo cáo tin nhắn' }).click();
  await entry.getByLabel('Mô tả vi phạm').fill('Mẫu báo cáo để kiểm thử xử lý riêng từng tin.');
  await entry.getByRole('button', { name: 'Gửi báo cáo' }).click();
  await entry.getByText('Đã gửi báo cáo đến bộ phận An toàn.').waitFor();
  await t.getByRole('button', { name: 'Tài liệu và bài tập' }).click();
  await t.getByText('Đăng tài liệu hoặc bài tập', { exact: true }).click();
  await t.getByLabel('Tiêu đề').fill('Phiếu bài tập mẫu');
  await t.getByLabel('Đường dẫn HTTPS').fill('https://example.com/document');
  await t.getByRole('button', { name: 'Đăng nội dung' }).click();
  await t.getByText('Đã đăng nội dung.').waitFor();
  await s.getByRole('button', { name: 'Tài liệu và bài tập' }).click();
  await s.getByRole('heading', { name: 'Phiếu bài tập mẫu' }).waitFor();
  assert.equal(
    await s.getByRole('link', { name: 'Mở tài liệu ngoài LearnBridge' }).getAttribute('href'),
    'https://example.com/document',
  );
  await s.getByRole('button', { name: 'Trao đổi', exact: true }).click();
  await go(a, '/admin/study-groups');
  await a.getByText('Bằng chứng · chỉ mục được báo cáo', { exact: true }).click();
  await a.getByText('Mẫu trao đổi hai cần kiểm duyệt', { exact: true }).waitFor();
  assert.equal(
    await a.getByText('Mẫu trao đổi một không cần kiểm duyệt', { exact: true }).count(),
    0,
  );
  await a.getByLabel('Lý do xử lý').fill('Tin nhắn mẫu đã được xác minh và ẩn.');
  await a.getByRole('checkbox', { name: 'Tôi xác nhận chỉ xử lý nội dung được báo cáo.' }).check();
  await a.getByRole('button', { name: 'Lưu quyết định' }).click();
  await s
    .getByText('Mẫu trao đổi hai cần kiểm duyệt', { exact: true })
    .waitFor({ state: 'hidden', timeout: 5000 });
  await s.getByText('Mẫu trao đổi một không cần kiểm duyệt', { exact: true }).waitFor();
  await t.getByRole('button', { name: 'Gỡ khỏi nhóm' }).click();
  await t.getByRole('button', { name: 'Xác nhận gỡ' }).click();
  await t.getByText('Đã gỡ quyền truy cập nhóm.').waitFor();
  await status(await call(s, path), 404);
  await status(await call(s, path + '/live'), 404);
  assert.equal(await s.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: subject group, nonmember/invited read denial, student acceptance, two live browser clients, resource sharing, report-only review and immediate hide, revoked access, mobile no overflow.',
  );
} finally {
  await browser.close();
}
