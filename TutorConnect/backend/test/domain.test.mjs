import test from 'node:test';
import assert from 'node:assert/strict';
import { BookingRequest, ContentStrategy, PopularStrategy, weeklySlots } from '../dist/domain.js';
test('Chỉ gia sư nhận/từ chối và không hoàn thành trước giờ', () => {
  const r = new BookingRequest('pending', 1000);
  assert.throws(() => r.apply('accept', 'student', 500), /trạng thái/);
  assert.equal(r.apply('accept', 'tutor', 500), 'accepted');
  assert.throws(() => r.apply('complete', 'tutor', 999), /kết thúc/);
  assert.equal(r.apply('complete', 'tutor', 3601001), 'completed');
  assert.throws(() => r.apply('cancel', 'student', 3602000), /trạng thái/);
});
test('Hủy giải phóng yêu cầu, không thể nhận lại', () => {
  const r = new BookingRequest('pending', 1000);
  assert.equal(r.apply('cancel', 'student', 500), 'cancelled');
  assert.throws(() => r.apply('accept', 'tutor', 600), /trạng thái/);
});
test('Lịch theo giờ Việt Nam và từ chối ngày không tồn tại', () => {
  assert.deepEqual(weeklySlots('2099-01-05', [{ day: 2, slot: 'morning' }]), [
    '08:00',
    '09:00',
    '10:00',
    '11:00',
  ]);
  assert.throws(() => weeklySlots('2099-02-30', []), /hợp lệ/);
});
test('Điểm xếp hạng và lý do có thể kiểm tra', () => {
  const base = {
    id: 1,
    rating: 4,
    reviews: 3,
    experience: 2,
    views: 5,
    price: 150000,
    city: 'Trà Vinh',
    mode: 'both',
    subjectIds: [1],
    gradeIds: [12],
    availability: [{ day: 2, slot: 'afternoon' }],
    goals: ['thi tốt nghiệp'],
    subjects: ['Toán'],
    headline: 'Ôn thi Toán',
    bio: '',
  };
  const other = {
    ...base,
    id: 2,
    views: 100,
    subjectIds: [5],
    gradeIds: [3],
    city: 'Đà Nẵng',
    price: 250000,
  };
  assert.equal(new PopularStrategy().rank({}, [base, other])[0].id, 2);
  const list = new ContentStrategy().rank(
    {
      subjectIds: [1],
      gradeId: 12,
      city: 'Trà Vinh',
      budget: 160000,
      availability: [{ day: 2, slot: 'afternoon' }],
    },
    [base, other],
  );
  assert.equal(list[0].id, 1);
  assert.ok(list[0].reasons.includes('Trong ngân sách'));
  assert.ok(list[0].reasons.includes('Trùng 1 buổi rảnh/tuần'));
});
