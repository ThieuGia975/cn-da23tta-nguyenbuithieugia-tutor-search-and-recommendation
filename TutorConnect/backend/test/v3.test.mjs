import test from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET = 'unit-test-secret-unit-test-secret-1234';
const { overlapsBusy } = await import('../dist/busy.js');
const { explain, normalizeMust, splitByMust, relaxations } = await import('../dist/matching.js');
const { embedOf } = await import('../dist/media.js');
const { rawMessage, seal, unseal, eventBody, multipart } = await import('../dist/google.js');
const tutor = (o = {}) => ({
  id: 1,
  name: 'A',
  subjectIds: [1],
  subjects: ['Toán'],
  gradeIds: [9],
  grades: ['Lớp 9'],
  mode: 'online',
  city: 'Trà Vinh',
  price: 140000,
  availability: [{ day: 3, slot: 'evening' }],
  ...o,
});
test('ghi chú chỉ chặn khi Bận; ghi chú không giờ = cả ngày', () => {
  assert.equal(overlapsBusy([{ s: '19:00', e: null }], '19:00'), true);
  assert.equal(overlapsBusy([{ s: '19:00', e: null }], '20:00'), false);
  assert.equal(overlapsBusy([{ s: null, e: null }], '08:00'), true);
  assert.equal(overlapsBusy([], '08:00'), false);
});
test('lý do cụ thể đúng định dạng và nêu điểm chưa khớp', () => {
  const c = {
    subjectIds: [1],
    gradeId: 9,
    mode: 'online',
    budget: 150000,
    availability: [{ day: 3, slot: 'evening' }],
  };
  assert.equal(
    explain(c, tutor()).summary,
    'Dạy Toán lớp 9 · học online · có lịch tối thứ ba · 140.000 đ/buổi',
  );
  const e = explain({ ...c, budget: 100000 }, tutor());
  assert.match(e.missed[0].text, /vượt ngân sách/);
});
test('bắt buộc loại hẳn; ưu tiên không loại; nới từng tiêu chí', () => {
  const c = { subjectIds: [1], mode: 'online', budget: 100000 };
  const ts = [tutor(), tutor({ id: 2, price: 90000 })];
  assert.deepEqual(normalizeMust(c, undefined), ['subject', 'mode']);
  assert.equal(splitByMust(c, ts, ['subject', 'mode']).eligible.length, 2);
  assert.deepEqual(
    splitByMust(c, ts, ['budget']).eligible.map((t) => t.id),
    [2],
  );
  const r = relaxations({ ...c, budget: 10000 }, ts, ['subject', 'budget']);
  assert.equal(r.find((x) => x.key === 'budget').count, 2);
});
test('chỉ nhận liên kết video YouTube/Vimeo/Drive', () => {
  assert.equal(
    embedOf('https://youtu.be/aqz-KE-bpKQ').embed,
    'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
  );
  assert.equal(
    embedOf('https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing').provider,
    'drive',
  );
  for (const bad of [
    'http://youtu.be/aqz-KE-bpKQ',
    'https://evil.com/watch?v=aqz-KE-bpKQ',
    'javascript:alert(1)',
    'https://youtube.com.evil.com/watch?v=aqz-KE-bpKQ',
  ])
    assert.throws(() => embedOf(bad));
});
test('mã hóa refresh token khứ hồi và không lộ bản rõ', () => {
  const s = seal('refresh-token-123');
  assert.ok(!s.includes('refresh'));
  assert.equal(unseal(s), 'refresh-token-123');
  assert.throws(() => unseal(s.replace(/.$/, 'A')));
});
test('email Gmail: tiêu đề UTF-8, chống chèn header', () => {
  const raw = Buffer.from(
    rawMessage('a@b.co', 'Nhắc lịch\r\nBcc: x@y.z', 'Xin chào'),
    'base64url',
  ).toString();
  assert.match(raw, /^To: a@b.co\r\nSubject: =\?UTF-8\?B\?/);
  assert.ok(!/\nBcc:/.test(raw));
  assert.throws(() => rawMessage('a@b.co\r\nBcc: x', 's', 'b'));
});
test('sự kiện Calendar đúng múi giờ VN và idempotent theo booking', () => {
  const e = eventBody(
    {
      id: 7,
      date: '2026-12-16',
      time: '19:00',
      subject: 'Toán',
      other: 'Lan Anh',
      mode: 'online',
      meetUrl: null,
      status: 'accepted',
    },
    'tutor',
  );
  assert.equal(e.start.dateTime, '2026-12-16T19:00:00+07:00');
  assert.equal(e.end.dateTime, '2026-12-16T20:00:00+07:00');
  assert.equal(e.extendedProperties.private.tcBooking, '7');
  assert.ok(multipart({ a: 1 }, 'text/plain', Buffer.from('x'), 'B').toString().endsWith('--B--'));
});
