import test from 'node:test';
import assert from 'node:assert/strict';
import { examAffinity, examIntent, readTutorIntent } from '../dist/tutor-intent.js';
const catalog = {
  subjects: [
    { id: 1, name: 'Toán' },
    { id: 6, name: 'Tiếng Anh' },
    { id: 10, name: 'IELTS / TOEIC' },
  ],
  grades: [
    { id: 9, name: 'Lớp 9' },
    { id: 13, name: 'Luyện thi vào lớp 10' },
  ],
  cities: ['Trà Vinh', 'TP. Hồ Chí Minh'],
};
test('Vietnamese intent normalizes accents and recognizes location, cap and time', () => {
  const a = readTutorIntent(
    'Tôi cần tìm gia sư dạy toán ở trà vinh, lớp 9, thứ Ba buổi tối, tối đa 150.000đ',
    catalog,
  );
  assert.deepEqual(a.criteria, {
    subjectIds: [1],
    goal: undefined,
    gradeId: 9,
    city: 'Trà Vinh',
    budget: 150000,
    availability: [{ day: 3, slot: 'evening' }],
    must: ['subject', 'grade', 'city', 'budget', 'availability'],
  });
  assert.equal(a.unknownCity, false);
  const b = readTutorIntent('học online thôi', catalog, a.criteria);
  assert.equal(b.criteria.mode, 'online');
  assert.equal(b.criteria.city, 'Trà Vinh');
  assert.deepEqual(b.criteria.subjectIds, [1]);
  const c = readTutorIntent('đâu cũng được', catalog, b.criteria);
  assert.equal(c.criteria.city, undefined);
  assert.ok(!c.criteria.must.includes('city'));
});
test('combined IELTS/TOEIC subject alone is not proof of specialization', () => {
  const broad = {
    subjects: ['Tiếng Anh', 'IELTS / TOEIC'],
    headline: 'Luyện TOEIC',
    bio: '',
    goals: [],
  };
  const yes = { ...broad, headline: 'Luyện IELTS 7.0' };
  const no = { ...broad, headline: 'Chuyên TOEIC, không dạy IELTS' };
  assert.equal(examIntent('cần tìm gia sư IELST'), 'IELTS');
  assert.equal(examAffinity(broad, 'IELTS'), 1);
  assert.equal(examAffinity(yes, 'IELTS'), 2);
  assert.equal(
    examAffinity({ ...broad, headline: 'IELTS 8.0 – chuyên Writing & Speaking' }, 'IELTS'),
    2,
  );
  assert.equal(examAffinity({ ...broad, headline: 'Đã thi IELTS 8.0' }, 'IELTS'), 1);
  assert.equal(examAffinity(no, 'IELTS'), 1);
  assert.equal(examAffinity({ ...yes, subjects: ['Toán'] }, 'IELTS'), 0);
  assert.equal(examAffinity({ ...broad, subjects: ['IELTS'] }, 'IELTS'), 2);
});
test('unsupported locality not silently discarded and entrance grade is exact', () => {
  assert.equal(readTutorIntent('Tìm gia sư Toán ở Phú Diễn', catalog).unknownCity, true);
  assert.equal(
    readTutorIntent('Cần gia sư Toán luyện thi vào lớp 10', catalog).criteria.gradeId,
    13,
  );
});
test('Biên Hòa does not imply Hóa học and decimal millions are valid budgets', () => {
  const meta = {
    ...catalog,
    subjects: [...catalog.subjects, { id: 3, name: 'Hóa học' }],
    cities: [...catalog.cities, 'Biên Hòa'],
  };
  const got = readTutorIntent('Tìm gia sư Toán ở Biên Hòa dưới 1,2 triệu', meta);
  assert.deepEqual(got.criteria.subjectIds, [1]);
  assert.equal(got.criteria.city, 'Biên Hòa');
  assert.equal(got.criteria.budget, 1200000);
});
