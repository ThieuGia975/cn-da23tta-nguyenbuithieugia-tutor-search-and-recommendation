import { fixtureLogin } from './fixture-login-path.mjs';
// Use only a fresh local TutorConnect demo database. Creates one synthetic scoped admin.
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
const b = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const password = 'TutorDemoPermissions!2026';
const email = 'qa-admin-roles@demo.test';
const name = 'Quản trị QA phạm vi';
const adminEmail = 'admin@giasu.local';
const errors = [];
const open = async (width) => {
  const p = await b.newPage({ viewport: { width, height: 900 } });
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) =>
    new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort(),
  );
  return p;
};
const login = (p, email, password) =>
  p.request.post(base.origin + '/admin-api' + fixtureLogin(email), { data: { email, password } });
const get = (p, path) => p.request.get(base.origin + '/admin-api' + path);
const go = (p, path) => p.goto(base.origin + path);
const status = async (response, wanted) => {
  assert.equal(response.status(), wanted, await response.text());
  return response;
};
try {
  const a = await open(1440),
    s = await open(390);
  const owner = await (await status(await login(a, adminEmail, 'password'), 200)).json();
  await go(a, '/admin');
  await a.getByRole('link', { name: 'Phân quyền quản trị' }).click();
  await a.getByRole('heading', { name: 'Phân quyền quản trị', exact: true }).waitFor();
  await a.getByRole('button', { name: 'Thêm quản trị viên', exact: true }).click();
  await a.getByLabel('Tên hiển thị').fill(name);
  await a.getByLabel('Email đăng nhập').fill(email);
  await a.getByLabel('Mật khẩu ban đầu').fill(password);
  await a.locator('#admin-role-create select[name=scope]').selectOption('vetting');
  await a.getByRole('button', { name: 'Tạo tài khoản quản trị' }).click();
  await a.getByText('Đã tạo quản trị viên theo phạm vi đã chọn.').waitFor();
  const row = a.getByRole('listitem').filter({ has: a.getByText(email, { exact: true }) });
  await row.getByText('Đang hoạt động', { exact: true }).waitFor();
  const admins = await (await get(a, '/privacy/admin/roles')).json();
  const id = admins.find((x) => x.email === email).id;
  await status(await login(s, email, password), 200);
  await status(await get(s, '/admin/tutors'), 200);
  await status(await get(s, '/admin/trust'), 403);
  await status(await get(s, '/privacy/admin/roles/audit'), 403);
  await go(s, '/admin/roles');
  await s.getByRole('heading', { name: 'Không có quyền mở mục này' }).waitFor();
  assert.equal(await s.getByRole('link', { name: 'Phân quyền quản trị' }).count(), 0);
  await row.getByRole('button', { name: 'Đổi quyền' }).click();
  await a.getByLabel('Phạm vi mới').selectOption('safety');
  await a.getByLabel('Lý do thay đổi').fill('Luân chuyển sang bộ phận an toàn');
  assert(await a.getByRole('button', { name: 'Lưu thay đổi' }).isDisabled());
  await a.getByLabel('Tôi xác nhận áp dụng thay đổi cho tài khoản này.').check();
  await a.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await a.getByText('Đã lưu thay đổi phân quyền.').waitFor();
  await row.getByText('Báo cáo và tranh chấp').waitFor();
  await status(await get(s, '/admin/tutors'), 401);
  await status(await login(s, email, password), 200);
  await status(await get(s, '/admin/tutors'), 403);
  await status(await get(s, '/admin/trust'), 200);
  const updateStatus = (id, data) =>
    a.request.patch(base.origin + '/admin-api/privacy/admin/roles/' + id + '/status', { data });
  await status(
    await updateStatus(owner.id, {
      active: false,
      expectedActive: true,
      confirm: true,
      reason: 'Xác nhận thử bảo vệ tài khoản',
    }),
    409,
  );
  async function change(label) {
    await row.getByRole('button', { name: label, exact: true }).click();
    await a.getByLabel('Lý do thay đổi').fill('Kiểm thử trạng thái phân quyền');
    await a.getByLabel('Tôi xác nhận áp dụng thay đổi cho tài khoản này.').check();
    await a.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await row
      .locator('.tc-chip')
      .filter({ hasText: label === 'Tạm ngưng' ? /^Tạm ngưng$/ : /^Đang hoạt động$/ })
      .waitFor();
  }
  await change('Tạm ngưng');
  await status(await get(s, '/admin/trust'), 401);
  await status(await login(s, email, password), 401);
  await a.getByLabel('Lọc theo trạng thái').selectOption('paused');
  await row.waitFor();
  await a.getByLabel('Lọc theo trạng thái').selectOption('');
  await change('Khôi phục');
  await status(await login(s, email, password), 200);
  await status(await get(s, '/admin/trust'), 200);
  const history = await (await get(a, '/privacy/admin/roles/audit')).json();
  assert.deepEqual(
    history.filter((x) => x.targetId === id).map((x) => x.action),
    [
      'privacy.scope.restored',
      'privacy.scope.suspended',
      'privacy.scope.updated',
      'privacy.scoped_admin.created',
    ],
  );
  await a.setViewportSize({ width: 390, height: 850 });
  assert.equal(await a.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: admin creation, scope guards, session revocation, suspend/restore access, protected super, audit, mobile.',
  );
} finally {
  await b.close();
}
