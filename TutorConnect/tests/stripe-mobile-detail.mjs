import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const host = new URL(process.env.TC_URL);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.equal(host.hostname, '127.0.0.1');
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
try {
  await Promise.all(
    [
      ['student', 'lananh', 'profile'],
      ['tutor', 'phuc', 'profile'],
      ['admin', 'admin', 'recommend-metrics'],
    ].map(async ([role, email, slug]) => {
      const p = await b.newPage({ viewport: { width: 320, height: 820 }, colorScheme: 'light' });
      assert.equal(
        (
          await p.request.post(host.origin + '/api/login/' + role, {
            data: { email: email + '@giasu.local', password: 'password' },
          })
        ).status(),
        200,
      );
      await p.goto(host.origin + '/' + role + '/' + slug);
      await p.locator('main h1').first().waitFor();
      if (role !== 'admin') await p.locator('input[type=file]').first().waitFor();
      else await p.getByRole('heading', { name: 'Nhóm gần đây' }).waitFor();
      const toggle = p.getByRole('button', { name: 'Chế độ tối' });
      for (const dark of [false, true]) {
        if (dark) await toggle.click();
        assert.equal(await toggle.getAttribute('aria-pressed'), String(dark));
        const out = await p.evaluate(async () => {
          await document.fonts.ready;
          return {
            size: document.documentElement.scrollWidth,
            off: [...document.querySelectorAll('main *')]
              .filter((e) => e.getBoundingClientRect().right > 321 && !e.closest('table'))
              .slice(0, 12)
              .map((e) => [e.tagName, e.className]),
          };
        });
        assert.equal(out.size, 320, role + ' ' + JSON.stringify(out));
        if (role === 'tutor')
          assert(await p.getByRole('button', { name: 'Đăng xuất', exact: true }).isVisible());
      }
      await p.close();
    }),
  );
  console.log(
    'PASS: Profile student/tutor and admin metrics (320px, both themes); mobile tutor logout remains accessible.',
  );
} finally {
  await b.close();
}
