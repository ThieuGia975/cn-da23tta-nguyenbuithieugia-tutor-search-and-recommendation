import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const base = new URL(process.env.TC_URL);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));
assert.equal(process.env.TC_RUN_ISOLATED, '1');
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const accounts = {
  student: 'lananh@giasu.local',
  tutor: 'phuc@giasu.local',
  admin: 'admin@giasu.local',
};
const failures = [],
  issues = [];
let runs = 0;
try {
  const api = await b.newPage();
  const { items } = await (await api.request.get(base.origin + '/api/tutors')).json();
  await api.close();
  const publicRoutes = [
    '/',
    '/tutors',
    '/tutors/' + items[0].id,
    '/compare',
    '/library',
    '/courses',
    '/recommend',
    '/assistant',
    '/privacy',
    '/terms',
    '/login',
    '/login/student',
    '/login/tutor',
    '/login/admin',
    '/register',
    '/does-not-exist',
  ];
  for (const width of [1440, 390, 320])
    await Promise.all(
      ['public', ...Object.keys(accounts)].map(async (role) => {
        const p = await b.newPage({
          viewport: { width, height: 900 },
          colorScheme: 'light',
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
        });
        p.setDefaultTimeout(9000);
        p.on('pageerror', (e) => issues.push(e.message));
        p.on('console', (m) => {
          if (m.type() === 'error' && m.text().includes('Content Security Policy'))
            issues.push(m.text());
        });
        await p.route('**/*', (r) =>
          new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort(),
        );
        if (accounts[role])
          assert.equal(
            (
              await p.request.post(base.origin + '/api/login/' + role, {
                data: { email: accounts[role], password: 'password' },
              })
            ).status(),
            200,
          );
        const home = role === 'public' ? '/' : '/' + role;
        const go = (path) => p.goto(base.origin + path, { waitUntil: 'domcontentloaded' });
        await go(home);
        const toggle = p.getByRole('button', { name: 'Chế độ tối', exact: true });
        const mode = () => p.locator('html').getAttribute('data-theme');
        await toggle.waitFor();
        assert.equal(await mode(), 'light');
        await p.emulateMedia({ colorScheme: 'dark' });
        await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
        await p.emulateMedia({ colorScheme: 'light' });
        await p.waitForFunction(() => document.documentElement.dataset.theme === 'light');
        await toggle.focus();
        await p.keyboard.press('Space');
        assert.equal(await mode(), 'dark');
        assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
        await p.reload();
        await toggle.waitFor();
        assert.equal(await mode(), 'dark');
        const routes =
          role === 'public'
            ? publicRoutes
            : await p
                .locator(
                  role === 'admin'
                    ? '#tc-admin-nav a[href^="/admin"]'
                    : '#workspace-navigation a[href^="/' + role + '"]',
                )
                .evaluateAll((es) => [...new Set(es.map((e) => e.pathname))]);
        if (role !== 'public') assert(routes.length >= 15, role + ' routes ' + routes.length);
        let lastMode = 'dark';
        for (const theme of ['dark', 'light']) {
          if (theme !== lastMode) await toggle.click();
          lastMode = theme;
          for (const path of routes) {
            try {
              assert.equal((await go(path))?.status(), 200);
              await p.locator('main h1').first().waitFor();
              if (!['/does-not-exist'].includes(path))
                assert(
                  !/Không thể mở trang|Không tìm thấy trang|Khu vực không khả dụng/.test(
                    await p.locator('main h1').first().innerText(),
                  ),
                );
              assert.equal(await mode(), theme);
              await p.evaluate(async () => {
                await document.fonts.ready;
              });
              const sizes = await p.evaluate(() => ({
                page: document.documentElement.scrollWidth,
                viewport: innerWidth,
                control: document.querySelector('.tc-theme-toggle')?.getBoundingClientRect().right,
              }));
              assert.equal(sizes.page, width, 'horizontal overflow');
              assert(sizes.control <= width + 1, 'theme control outside viewport');
              runs++;
              if (
                process.env.TC_IMAGE_DIR &&
                width !== 320 &&
                [
                  '/',
                  '/tutors',
                  '/admin',
                  '/student',
                  '/tutor',
                  '/login',
                  '/courses',
                  '/student/messages',
                ].includes(path)
              ) {
                await p.screenshot({
                  path:
                    process.env.TC_IMAGE_DIR +
                    '/' +
                    path.replaceAll('/', '-') +
                    '-' +
                    width +
                    '-' +
                    theme +
                    '.png',
                });
              }
            } catch (e) {
              failures.push({ path, width, theme, error: String(e).slice(0, 300) });
            }
          }
        }
        await p.close();
      }),
    );
  console.log('Completed matrix:', runs, 'checks; issues', issues, 'failures', failures);
  assert.deepEqual(failures, []);
  assert.deepEqual(issues, []);
} finally {
  await b.close();
}
