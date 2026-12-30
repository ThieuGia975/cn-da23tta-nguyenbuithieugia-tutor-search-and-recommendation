// Exercise text and image recall with real browsers and ordinary demo accounts.
// Run only against a disposable local TutorConnect demo database.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const target = new URL(process.env.TC_URL);
assert.ok(
  ['http:', 'https:'].includes(target.protocol) &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) &&
    target.pathname === '/' &&
    !target.username &&
    !target.password &&
    !target.search &&
    !target.hash,
);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
const base = target.origin,
  { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
});
const errors = [];
async function req(p, endpoint, method = 'GET', data, want = 200) {
  const r = await p.request.fetch(base + '/api' + endpoint, { method, data });
  assert.equal(r.status(), want, endpoint + ': ' + (r.status() === want ? '' : await r.text()));
  return r;
}
const reply = async (...args) => (await req(...args)).json();
async function login(role, email, width) {
  const p = await browser.newPage({
    viewport: { width, height: 910 },
    colorScheme: width === 390 ? 'dark' : 'light',
  });
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) =>
    new URL(r.request().url()).origin === base ? r.continue() : r.abort(),
  );
  await reply(p, '/login/' + role, 'POST', { email, password: 'password' });
  return p;
}
const go = (p, path) => p.goto(base + path);
const directLog = (p) => p.getByRole('log', { name: 'Lịch sử tin nhắn' });
const groupLog = (p) => p.getByRole('log', { name: 'Tin nhắn nhóm' });
const noOverflow = async (p, width) =>
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
const recalled = 'Tin nhắn đã được thu hồi';
async function retrieve(p, route, group = false) {
  const result = await reply(p, route);
  return group ? result.entries : (result.items ?? result);
}
async function checkHidden(p, route, id, text, group = false) {
  const list = await retrieve(p, route, group);
  const item = list.find((x) => x.id === id);
  assert(item && item.recalled);
  assert.equal(group ? item.body : item.text, null);
  assert(!JSON.stringify(list).includes(text));
}
async function recallInUi(article) {
  await article.getByRole('button', { name: 'Thu hồi tin nhắn' }).click();
  await article.getByRole('button', { name: 'Giữ lại' }).click();
  assert.equal(await article.getByRole('button', { name: 'Xác nhận thu hồi' }).count(), 0);
  await article.getByRole('button', { name: 'Thu hồi tin nhắn' }).click();
  await article.getByRole('button', { name: 'Xác nhận thu hồi' }).click();
}
try {
  const [learner, tutor, other, moderator] = await Promise.all([
    login('student', 'lananh@giasu.local', 390),
    login('tutor', 'triet@giasu.local', 1440),
    login('student', 'huy@giasu.local', 390),
    login('admin', 'admin@giasu.local', 1440),
  ]);
  const conv = await reply(learner, '/conversations', 'POST', { tutorId: 1 }),
    dm = '/conversations/' + conv.id;
  const path = (role) => '/' + role + '/messages?tab=direct&chat=' + conv.id;
  await Promise.all([go(learner, path('student')), go(tutor, path('tutor'))]);
  const directText = 'Văn bản kiểm thử thu hồi và báo cáo';
  const msg = await reply(tutor, dm + '/messages', 'POST', { text: directText }, 201);
  const receiver = directLog(learner).getByRole('article').filter({ hasText: directText });
  const sender = directLog(tutor).getByRole('article').filter({ hasText: directText });
  await receiver.waitFor();
  await sender.waitFor();
  assert.equal(await receiver.getByRole('button', { name: 'Thu hồi tin nhắn' }).count(), 0);
  const directRecall = dm + '/messages/' + msg.id + '/recall';
  await req(learner, directRecall, 'POST', {}, 404);
  await req(other, directRecall, 'POST', {}, 404);
  const report = await reply(
    learner,
    dm + '/report',
    'POST',
    { messageId: msg.id, reason: 'other', detail: 'Báo cáo mẫu nhằm kiểm tra tin nhắn thu hồi.' },
    201,
  );
  await recallInUi(sender);
  await directLog(learner).getByText(recalled, { exact: true }).waitFor({ timeout: 5000 });
  assert.equal(await directLog(learner).getByText(directText, { exact: true }).count(), 0);
  await checkHidden(learner, dm, msg.id, directText);
  await checkHidden(tutor, dm, msg.id, directText);
  await req(tutor, directRecall, 'POST', {}); // a retried request is idempotent
  const rows = await reply(learner, '/conversations');
  assert.equal(rows.find((c) => c.id === conv.id).lastText, recalled);
  const queue = await reply(moderator, '/admin/trust?report=' + report.id);
  assert.equal(queue[0].evidence, directText);
  await learner.reload();
  await directLog(learner).getByText(recalled, { exact: true }).waitFor();
  assert.equal(await directLog(learner).getByText(directText, { exact: true }).count(), 0);
  await noOverflow(learner, 390);

  const png =
    'iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAALElEQVR4nO3NMQ0AAAgDsPn3hQZMIAIZcDTp31TPiYjFYrFYLBaLxWKx+G+8q+veJmHpRzAAAAAASUVORK5CYII=';
  const { id: fileId } = await reply(
    tutor,
    dm + '/attachments',
    'POST',
    { name: 'tep-thu-hoi.png', mime: 'image/png', data: png },
    201,
  );
  const filePath = dm + '/attachments/' + fileId;
  await req(learner, filePath);
  await req(learner, filePath + '/recall', 'POST', {}, 404);
  await req(tutor, filePath + '/recall', 'POST', {});
  await req(learner, filePath, 'GET', undefined, 404);
  await directLog(learner)
    .getByText('Ảnh đã được thu hồi', { exact: true })
    .waitFor({ timeout: 5000 });
  const files = await reply(learner, dm + '/attachments');
  assert(files.find((x) => x.id === fileId).recalled);
  assert(!JSON.stringify(files).includes('tep-thu-hoi'));

  const booking = '/bookings/1',
    bookingText = 'Tin nhắn thử cho buổi học đã hoàn thành';
  const bk = await reply(learner, booking + '/messages', 'POST', { text: bookingText }, 201);
  await req(tutor, booking + '/messages/' + bk.id + '/recall', 'POST', {}, 404);
  await req(learner, booking + '/messages/' + bk.id + '/recall', 'POST', {});
  await checkHidden(tutor, booking + '/messages', bk.id, bookingText);
  await req(
    tutor,
    booking + '/report',
    'POST',
    { messageId: bk.id, reason: 'other', detail: 'Tin này đã được thu hồi trước khi báo cáo.' },
    404,
  );

  const subjects = (await reply(tutor, '/study-groups/options')).subjects;
  const group = await reply(
    tutor,
    '/study-groups',
    'POST',
    { title: 'Nhóm thử thu hồi tin nhắn', subjectId: subjects[0].id },
    201,
  );
  const gp = '/study-groups/' + group.id;
  await req(tutor, gp + '/invite', 'POST', { email: 'lananh@giasu.local' }, 201);
  await req(learner, gp + '/invitation', 'POST', { accepted: true });
  await Promise.all([
    go(learner, '/student/study-groups?group=' + group.id),
    go(tutor, '/tutor/study-groups?group=' + group.id),
  ]);
  const groupText = 'Tin nhắn kiểm thử thu hồi trong nhóm học';
  const entry = await reply(
    learner,
    gp + '/entries',
    'POST',
    { kind: 'chat', body: groupText },
    201,
  );
  await groupLog(tutor).getByText(groupText, { exact: true }).waitFor({ timeout: 5000 });
  await req(tutor, gp + '/entries/' + entry.id + '/recall', 'POST', {}, 404);
  await req(other, gp + '/entries/' + entry.id + '/recall', 'POST', {}, 404);
  const groupReport = await reply(
    tutor,
    gp + '/entries/' + entry.id + '/report',
    'POST',
    { reason: 'other', description: 'Báo cáo mẫu kiểm tra lưu bằng chứng nhóm.' },
    201,
  );
  await recallInUi(groupLog(learner).getByRole('article').filter({ hasText: groupText }));
  await groupLog(tutor).getByText(recalled, { exact: true }).waitFor({ timeout: 5000 });
  assert.equal(await groupLog(tutor).getByText(groupText, { exact: true }).count(), 0);
  await checkHidden(learner, gp, entry.id, groupText, true);
  await checkHidden(tutor, gp, entry.id, groupText, true);
  const reportList = await reply(moderator, '/admin/study-groups/reports');
  assert.equal(reportList.find((x) => x.id === groupReport.id).body, groupText);
  const material = await reply(
    tutor,
    gp + '/entries',
    'POST',
    { kind: 'material', title: 'Học liệu thử', body: 'Nội dung', link: 'https://example.com/file' },
    201,
  );
  await req(tutor, gp + '/entries/' + material.id + '/recall', 'POST', {}, 404);
  await noOverflow(learner, 390);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: recall for direct chat, lesson chat, images and group chat; participants see a live tombstone, cannot recall another sender’s message, never receive recalled text or image, and existing exact report evidence is preserved.',
  );
} finally {
  await browser.close();
}
