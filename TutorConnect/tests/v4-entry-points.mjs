// Browser validation for the new route wiring. Use a disposable standard demo database.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const url = new URL(process.env.TC_URL);
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    url.pathname === '/' &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash,
);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const routes = {
  public: ['/', '/courses'],
  student: ['/student/courses', '/student/study-groups', '/student/payments'],
  tutor: ['/tutor/courses', '/tutor/study-groups'],
  admin: ['/admin/courses', '/admin/study-groups', '/admin/roles'],
};
const accounts = {
  student: 'lananh@giasu.local',
  tutor: 'phuc@giasu.local',
  admin: 'admin@giasu.local',
};
const issues = [];
try {
  for (const width of [1440, 1181, 390, 320]) {
    await Promise.all(
      Object.entries(routes)
        .filter(([role]) => width !== 1181 || role === 'public')
        .map(async ([role, paths]) => {
          const page = await b.newPage({
            viewport: { width, height: 900 },
            serviceWorkers: 'block',
            reducedMotion: 'reduce',
          });
          page.setDefaultTimeout(10000);
          page.on('pageerror', (e) => issues.push(e.message));
          await page.route('**/*', (r) =>
            new URL(r.request().url()).origin === url.origin ? r.continue() : r.abort(),
          );
          if (accounts[role])
            assert.equal(
              (
                await page.request.post(url.origin + '/api/login/' + role, {
                  data: { email: accounts[role], password: 'password' },
                })
              ).status(),
              200,
            );
          for (const path of paths) {
            assert.equal(
              (await page.goto(url.origin + path, { waitUntil: 'domcontentloaded' })).status(),
              200,
            );
            await page.locator('main h1').first().waitFor();
            await page.waitForLoadState('networkidle').catch(() => {});
            assert(
              !/Không thể mở trang|Không tìm thấy trang|Khu vực không khả dụng/.test(
                await page.locator('main h1').first().textContent(),
              ),
              path,
            );
            assert.equal(
              await page.evaluate(() => document.documentElement.scrollWidth),
              width,
              path + ' overflow at ' + width + 'px',
            );
          }
          if (role === 'public') {
            await page.goto(url.origin + '/');
            if (width <= 1180) await page.getByRole('button', { name: 'Menu chính' }).click();
            await page
              .locator('header')
              .getByRole('link', { name: 'Khóa học', exact: true })
              .click();
            await page.waitForURL('**/courses');
          }
          await page.close();
        }),
    );
  }
  assert.deepEqual(issues, []);
  console.log(
    'PASS: v4 entry points public, student, tutor, admin at 1440/390/320; desktop header at 1181 fits.',
  );
} finally {
  await b.close();
}
