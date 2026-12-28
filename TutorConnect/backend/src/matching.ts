import { normalize, type Criteria, type Slot, type Tutor } from './domain.js';
// Tiêu chí "bắt buộc" loại hẳn gia sư không đáp ứng; tiêu chí "ưu tiên" chỉ cộng/trừ điểm xếp hạng.
export const MUST_KEYS = ['subject', 'grade', 'mode', 'city', 'budget', 'availability'] as const;
export type MustKey = (typeof MUST_KEYS)[number];
export const mustLabel: Record<MustKey, string> = {
  subject: 'môn học',
  grade: 'cấp lớp',
  mode: 'hình thức học',
  city: 'khu vực',
  budget: 'mức học phí tối đa',
  availability: 'khung giờ rảnh',
};
const dayWord = [
  '',
  '',
  'thứ hai',
  'thứ ba',
  'thứ tư',
  'thứ năm',
  'thứ sáu',
  'thứ bảy',
  'chủ nhật',
];
const slotWord = { morning: 'sáng', afternoon: 'chiều', evening: 'tối' } as const;
export const vnd = (n: number) => new Intl.NumberFormat('vi-VN').format(Math.round(n)) + ' đ';
const slotText = (s: Slot) => slotWord[s.slot] + ' ' + dayWord[s.day];
const sameSlot = (a: Slot, b: Slot) => a.day === b.day && a.slot === b.slot;
export type Reason = { key: MustKey; text: string };
export type Explanation = { summary: string; matched: Reason[]; missed: Reason[] };
export function provided(c: Criteria, key: MustKey): boolean {
  switch (key) {
    case 'subject':
      return !!c.subjectIds?.length;
    case 'grade':
      return !!c.gradeId;
    case 'mode':
      return !!c.mode && c.mode !== 'both';
    case 'city':
      return !!c.city;
    case 'budget':
      return !!c.budget;
    case 'availability':
      return !!c.availability?.length;
  }
}
export function satisfies(c: Criteria, t: Tutor, key: MustKey): boolean {
  switch (key) {
    case 'subject':
      return t.subjectIds.some((id) => c.subjectIds!.includes(id));
    case 'grade':
      return t.gradeIds.includes(c.gradeId!);
    case 'mode':
      return t.mode === 'both' || t.mode === c.mode;
    case 'city':
      return normalize(c.city!) === normalize(t.city);
    case 'budget':
      return t.price > 0 && t.price <= c.budget!;
    case 'availability':
      return c.availability!.some((a) => t.availability.some((x) => sameSlot(a, x)));
  }
}
// Mặc định giữ hành vi cũ (môn và hình thức là bắt buộc) nhưng giờ người học thấy và đổi được.
export function defaultMust(c: Criteria): MustKey[] {
  return (['subject', 'mode'] as MustKey[]).filter((k) => provided(c, k));
}
export function normalizeMust(c: Criteria, raw?: readonly string[]): MustKey[] {
  const chosen =
    raw === undefined
      ? defaultMust(c)
      : raw.filter((k): k is MustKey => (MUST_KEYS as readonly string[]).includes(k));
  return [...new Set(chosen)].filter((k) => provided(c, k));
}
export function splitByMust(c: Criteria, tutors: Tutor[], must: MustKey[]) {
  const eligible: Tutor[] = [];
  const failed = new Map<number, MustKey[]>();
  for (const t of tutors) {
    const bad = must.filter((k) => !satisfies(c, t, k));
    if (bad.length) failed.set(t.id, bad);
    else eligible.push(t);
  }
  return { eligible, failed };
}
export type Relaxation = { key: MustKey; label: string; count: number; message: string };
// Khi không có kết quả: với từng tiêu chí bắt buộc, đếm số gia sư nếu chỉ nới đúng tiêu chí đó. Không tự đổi yêu cầu.
export function relaxations(c: Criteria, tutors: Tutor[], must: MustKey[]): Relaxation[] {
  return must
    .map((key) => {
      const rest = must.filter((k) => k !== key);
      const count = tutors.filter((t) => rest.every((k) => satisfies(c, t, k))).length;
      const label = mustLabel[key];
      return {
        key,
        label,
        count,
        message: count
          ? 'Chuyển "' + label + '" từ bắt buộc sang ưu tiên để xem ' + count + ' gia sư.'
          : 'Nới riêng "' + label + '" chưa đủ để có kết quả.',
      };
    })
    .sort((a, b) => b.count - a.count);
}
export function explain(c: Criteria, t: Tutor): Explanation {
  const matched: Reason[] = [],
    missed: Reason[] = [];
  const ok = (key: MustKey, text: string) => matched.push({ key, text }),
    no = (key: MustKey, text: string) => missed.push({ key, text });
  let teach = '';
  if (provided(c, 'subject')) {
    const names = t.subjectIds.flatMap((id, i) =>
      c.subjectIds!.includes(id) ? [t.subjects[i]] : [],
    );
    if (names.length) teach = 'Dạy ' + names.join(' & ');
    else no('subject', 'Không dạy môn bạn chọn');
  }
  if (provided(c, 'grade')) {
    const g = t.grades[t.gradeIds.indexOf(c.gradeId!)];
    if (g) {
      const lower = g.charAt(0).toLowerCase() + g.slice(1);
      teach = teach ? teach + ' ' + lower : 'Dạy ' + lower;
    } else no('grade', 'Chưa khai báo dạy cấp lớp này');
  }
  if (teach) ok(provided(c, 'subject') ? 'subject' : 'grade', teach);
  if (provided(c, 'mode')) {
    if (satisfies(c, t, 'mode')) ok('mode', c.mode === 'online' ? 'học online' : 'học trực tiếp');
    else no('mode', 'Không dạy ' + (c.mode === 'online' ? 'online' : 'trực tiếp'));
  }
  if (provided(c, 'city')) {
    if (normalize(c.city!) === normalize(t.city)) ok('city', 'tại ' + t.city);
    else no('city', 'Ở ' + (t.city || 'khu vực khác') + ', không phải ' + c.city);
  }
  if (provided(c, 'availability')) {
    const hit = c.availability!.filter((a) => t.availability.some((x) => sameSlot(a, x))),
      miss = c.availability!.filter((a) => !t.availability.some((x) => sameSlot(a, x)));
    if (hit.length) ok('availability', 'có lịch ' + hit.slice(0, 3).map(slotText).join(', '));
    if (miss.length && !hit.length)
      no('availability', 'Chưa có lịch ' + miss.slice(0, 3).map(slotText).join(', '));
    else if (miss.length)
      no('availability', 'Chưa có lịch ' + miss.slice(0, 2).map(slotText).join(', '));
  }
  const fee =
    t.price > 0
      ? (t.priceScope === 'minimum' ? 'Từ ' : t.priceScope === 'matched-max' ? 'Tối đa ' : '') +
        vnd(t.price) +
        '/buổi'
      : 'Chưa cập nhật học phí';
  if (provided(c, 'budget')) {
    if (t.price > 0 && t.price <= c.budget!) ok('budget', fee);
    else
      no(
        'budget',
        t.price > 0
          ? fee + ', vượt ngân sách ' + vnd(c.budget!) + ' (' + vnd(t.price - c.budget!) + ')'
          : fee,
      );
  } else if (t.price > 0) matched.push({ key: 'budget', text: fee });
  return { summary: matched.map((m) => m.text).join(' · '), matched, missed };
}
export const SCORE_NOTE =
  'Điểm phù hợp là điểm xếp hạng cộng từ các tiêu chí bạn nhập (môn, lớp, giờ, học phí…), không phải độ chính xác của AI và không dự đoán kết quả học.';
