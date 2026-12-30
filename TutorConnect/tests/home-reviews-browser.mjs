// Read-only smoke test for the public homepage on a local seed database.
// Run with TC_RUN_ISOLATED=1 TC_URL=http://127.0.0.1:33921 CHROME=/path/to/chromium node tests/home-reviews-browser.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const local = new URL(process.env.TC_URL || 'http://127.0.0.1:33921');
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert(
  ['127.0.0.1', 'localhost', '[::1]'].includes(local.hostname) &&
    local.pathname === '/' &&
    !local.username &&
    !local.password &&
    !local.search &&
    !local.hash,
);
const { chromium } = createRequire(import.meta.url)('playwright');
const response = await fetch(local.origin + '/api/home-stats');
assert(response.ok);
const stats = await response.json();
assert(stats.reviewItems.length > 2 && stats.reviewItems.length <= 8);
assert(stats.reviews >= stats.reviewItems.length);
for (const item of stats.reviewItems) {
  assert(
    item.rating >= 4 && item.rating <= 5 && item.comment.trim() && item.subjectName && item.tutorId,
  );
  assert.deepEqual(
    Object.keys(item).sort(),
    ['comment', 'id', 'rating', 'subjectName', 'tutorId', 'tutorName'].sort(),
  );
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
try {
  for (const width of [1440, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === local.origin ? route.continue() : route.abort(),
    );
    await page.goto(local.origin + '/');
    const home = page.getByRole('region', { name: 'Học viên nói gì sau buổi học?' });
    await home.waitFor();
    const quotes = home.getByRole('blockquote');
    assert.equal(await quotes.count(), 2);
    assert.equal(await quotes.first().textContent(), stats.reviewItems[0].comment);
    assert(await home.getByText('Học viên LearnBridge', { exact: true }).first().isVisible());
    const next = home.getByRole('button', { name: 'Xem nhóm nhận xét tiếp theo' });
    const prev = home.getByRole('button', { name: 'Xem nhóm nhận xét trước' });
    assert.equal(await prev.getAttribute('aria-disabled'), 'true');
    await next.focus();
    await page.keyboard.press('Enter');
    assert.equal(
      await home.getByRole('status').textContent(),
      'Trang 2 / ' + Math.ceil(stats.reviewItems.length / 2),
    );
    assert.equal(await quotes.first().textContent(), stats.reviewItems[2].comment);
    assert(await next.evaluate((el) => el === document.activeElement));
    const link = home.getByRole('link', { name: /Xem gia sư/ }).first();
    assert.equal(await link.getAttribute('href'), '/tutors/' + stats.reviewItems[2].tutorId);
    await prev.click();
    assert.equal(await quotes.first().textContent(), stats.reviewItems[0].comment);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    'PASS: public 4–5-star quotes, anonymous payload, actual linked tutor, keyboard navigation and responsive 1440/390/320.',
  );
} finally {
  await browser.close();
}
