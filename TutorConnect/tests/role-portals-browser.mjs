import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const url = new URL(process.env.TC_URL);
assert.equal(url.hostname, '127.0.0.1');
assert.equal(process.env.TC_RUN_ISOLATED, '1');
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const origin = url.origin;
const cases = [
  {
    role: 'student',
    label: 'Học sinh / Phụ huynh',
    email: 'lananh@giasu.local',
    other: 'phuc@giasu.local',
  },
  { role: 'tutor', label: 'Gia sư', email: 'phuc@giasu.local', other: 'admin@giasu.local' },
  {
    role: 'admin',
    label: 'Quản trị viên',
    email: 'admin@giasu.local',
    other: 'lananh@giasu.local',
  },
];
const failures = [];
try {
  for (const c of cases) {
    const p = await browser.newPage({ viewport: { width: 390, height: 840 } });
    p.on('pageerror', (e) => failures.push(String(e)));
    if (c.role === 'admin') await p.goto(origin + '/admin/login');
    else {
      await p.goto(origin + '/login');
      await p.getByRole('heading', { name: 'Chọn cổng đăng nhập' }).waitFor();
      await p
        .getByRole('navigation', { name: 'Cổng đăng nhập' })
        .locator('a[href="/login/' + c.role + '"]')
        .click();
      await p.waitForURL('**/login/' + c.role);
    }
    await p.getByRole('heading', { name: c.label, exact: true }).waitFor();
    if (c.role === 'admin') {
      assert.equal(await p.getByRole('button', { name: /Google|Facebook/ }).count(), 0);
      assert.equal(await p.getByRole('link', { name: 'Đăng ký ngay', exact: true }).count(), 0);
    } else {
      const social = p.getByRole('button', { name: /Google/ });
      await social.waitFor();
      assert(await social.isDisabled());
    }
    const wrong = await p.request.post(
      origin + (c.role === 'admin' ? '/admin-api' : '/api') + '/login/' + c.role,
      { data: { email: c.other, password: 'password' } },
    );
    assert.equal(wrong.status(), 403);
    assert(!wrong.headers()['set-cookie']);
    if (c.role !== 'student') {
      const legacy = await p.request.post(origin + '/api/login', {
        data: { email: c.email, password: 'password' },
      });
      assert.equal(legacy.status(), 403);
      assert(!legacy.headers()['set-cookie']);
    }
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    await p.getByLabel('Email', { exact: true }).fill(c.email);
    await p.locator('input[name=password]').fill('password');
    await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await p.waitForURL(origin + '/' + c.role);
    const me = await (
      await p.request.get(origin + (c.role === 'admin' ? '/admin-api' : '/api') + '/me')
    ).json();
    assert.equal(me.role, c.role);
    await p.close();
  }
  const guest = await browser.newPage({ viewport: { width: 320, height: 800 } });
  await guest.goto(origin + '/admin/roles');
  await guest.waitForURL('**/admin/login');
  await guest.goto(origin + '/register?role=tutor');
  await guest.getByRole('radio', { name: /Gia sư/ }).waitFor();
  assert(await guest.getByRole('radio', { name: /Gia sư/ }).isChecked());
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 320);
  const socialAdmin = await guest.request.post(origin + '/api/auth/social/start', {
    data: { provider: 'google', role: 'admin', intent: 'register' },
  });
  assert.equal(socialAdmin.status(), 400);
  await guest.close();
  assert.deepEqual(failures, []);
  console.log(
    'PASS: three role portals, password sessions, cross-role denial, guest redirect, tutor registration, admin social disallowed (390/320px).',
  );
} finally {
  await browser.close();
}
