import { tutorPrice } from './subject-pricing.js';
import { criteriaSchema, enrich } from './catalog.js';
import {
  ContentStrategy,
  cityList,
  normalize,
  type Criteria,
  type Tutor,
  type User,
} from './domain.js';
import { rows } from './db.js';
import { explain, mustLabel, provided, satisfies, type MustKey, type Reason } from './matching.js';
import {
  examAffinity,
  examIntent,
  followUpCue,
  readTutorIntent,
  tutorSearchCue,
  type CatalogMeta,
} from './tutor-intent.js';

const keys = ['subject', 'grade', 'mode', 'city', 'budget', 'availability'] as const;
const examLabel = (g: string) => (g === 'IELTS' ? 'IELTS' : 'TOEIC');
const questions = [
  'Tôi cần tìm gia sư dạy Toán ở Trà Vinh',
  'Tìm gia sư luyện IELTS',
  'Tìm gia sư Toán lớp 9 online dưới 150k',
];
const updatePrompt = (answer: string) => ({
  answer,
  items: [],
  alternatives: [],
  suggestions: questions,
  source: 'search' as const,
});
// The request is scoped to approved/active tutors; grade is pruned in SQL; budget uses contextual subject rates.
// Keyset batches avoid the old top-300-by-popularity cutoff and bound response memory.
async function* candidates(c: Criteria, user: User | null) {
  const filter = ["t.Status='approved'", 'u.IsActive=1'],
    args: (number | string)[] = [];
  if (c.gradeId && c.must?.includes('grade')) {
    filter.push('EXISTS(SELECT 1 FROM tutor_grades g WHERE g.TutorID=t.TutorID AND g.GradeID=?)');
    args.push(c.gradeId);
  }
  const anchors: string[] = [];
  if (c.subjectIds?.length) {
    anchors.push(
      'EXISTS(SELECT 1 FROM tutor_subjects a WHERE a.TutorID=t.TutorID AND a.SubjectID IN (' +
        c.subjectIds.map(() => '?').join(',') +
        '))',
    );
    args.push(...c.subjectIds);
  }
  if (c.city) {
    anchors.push('TRIM(t.City)=?');
    args.push(c.city);
  }
  if (anchors.length) filter.push('(' + anchors.join(' OR ') + ')');
  let last = 0;
  for (;;) {
    const part = await rows(
      'SELECT t.*,u.FullName,EXISTS(SELECT 1 FROM profile_images im WHERE im.UserID=t.UserID) HasAvatar FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE ' +
        filter.join(' AND ') +
        ' AND t.TutorID>? ORDER BY t.TutorID LIMIT 150',
      [...args, last],
    );
    if (!part.length) break;
    yield await enrich(part, user?.role === 'student' ? user.id : undefined);
    if (part.length < 150) break;
    last = Number(part.at(-1)!.TutorID);
  }
}
const present = (c: Criteria, k: MustKey) =>
  provided(c, k) || (k === 'subject' && !!examIntent(c.goal));
function exact(c: Criteria, t: Tutor, k: MustKey) {
  if (k === 'city') return normalize(c.city!) === normalize(t.city); // Explicit location is never satisfied by remote teaching.
  if (k === 'subject') {
    const e = examIntent(c.goal);
    return e ? examAffinity(t, e) === 2 : c.subjectIds!.every((id) => t.subjectIds.includes(id));
  }
  return satisfies(c, t, k);
}
const extraReason = (c: Criteria, t: Tutor, k: MustKey): Reason => {
  const exam = examIntent(c.goal);
  if (k === 'subject' && exam)
    return {
      key: k,
      text: 'Có dạy tiếng Anh hoặc chứng chỉ liên quan, nhưng hồ sơ chưa xác nhận chuyên ' + exam,
    };
  if (k === 'subject')
    return {
      key: k,
      text: t.subjectIds.some((id) => c.subjectIds?.includes(id))
        ? 'Chỉ dạy một phần số môn bạn yêu cầu'
        : 'Không dạy môn bạn yêu cầu',
    };
  if (k === 'city')
    return {
      key: k,
      text: t.city ? 'Ở ' + t.city + ', không phải ' + c.city : 'Hồ sơ chưa có khu vực ' + c.city,
    };
  return { key: k, text: 'Chưa khớp ' + mustLabel[k] };
};
function label(c: Criteria, meta: CatalogMeta) {
  const exam = examIntent(c.goal);
  const subjects = exam
    ? ['luyện ' + examLabel(exam)]
    : meta.subjects.filter((s) => c.subjectIds?.includes(s.id)).map((s) => s.name);
  return [
    ...subjects,
    meta.grades.find((g) => g.id === c.gradeId)?.name,
    c.city,
    c.mode === 'online' ? 'online' : c.mode === 'offline' ? 'trực tiếp' : '',
    c.budget ? 'tối đa ' + c.budget.toLocaleString('vi-VN') + ' đ/buổi' : '',
    c.availability?.length ? 'theo khung giờ bạn nêu' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
export async function tutorConversation(message: string, rawCriteria: unknown, user: User | null) {
  const clean = normalize(message);
  const previous = criteriaSchema.safeParse(rawCriteria);
  const prior =
    previous.success && followUpCue(clean)
      ? { ...previous.data, goal: examIntent(previous.data.goal) }
      : undefined;
  const hasCue = tutorSearchCue(clean);
  // Questions about a platform workflow still go to the FAQ. Standalone named
  // subjects, exam intent and short refinements are also recognized.
  if (!hasCue && !prior && /\b(?:cach|lam sao|the nao|huong dan|tai sao)\b/.test(clean))
    return null;
  const [subjects, grades] = await Promise.all([
    rows<{ id: number; name: string }>(
      'SELECT SubjectID id,SubjectName name FROM subjects ORDER BY SubjectID',
    ),
    rows<{ id: number; name: string }>(
      'SELECT GradeID id,GradeName name FROM grade_levels ORDER BY SortOrder,GradeID',
    ),
  ]);
  const meta = { subjects, grades, cities: cityList };
  if (prior?.city && !meta.cities.some((city) => normalize(city) === normalize(prior.city!)))
    delete prior.city;
  const parsed = readTutorIntent(message, meta, prior);
  if (
    !hasCue &&
    !prior &&
    !parsed.edited.has('subject') &&
    !parsed.edited.has('exam') &&
    !(parsed.edited.has('city') && /\bgia su\b/.test(clean))
  )
    return null;
  if (parsed.unknownCity)
    return updatePrompt(
      'Mình chưa nhận ra khu vực bạn vừa nhập. Bạn có thể nhập tên tỉnh/thành trong danh mục LearnBridge, hoặc nói “không cần khu vực” nếu muốn học online.',
    );
  if (prior && !parsed.edited.size)
    return updatePrompt(
      'Mình chưa nhận ra tiêu chí bạn muốn đổi. Bạn có thể nói “online thôi”, “dưới 150k” hoặc bắt đầu một nhu cầu mới.',
    );
  const c = criteriaSchema.parse(parsed.criteria);
  // Do not revive profile preferences or query history for an explicit chat search.
  if (!(c.subjectIds?.length || c.city || c.gradeId || examIntent(c.goal)))
    return updatePrompt(
      'Bạn muốn tìm gia sư dạy môn nào hoặc ở tỉnh/thành nào? Nêu thêm lớp, học phí hoặc giờ rảnh nếu có.',
    );
  const selected = keys.filter((k) => present(c, k)),
    hard = selected.filter((k) => c.must?.includes(k) || k === 'subject' || k === 'city');
  c.must = hard;
  const content = new ContentStrategy(),
    exam = examIntent(c.goal);
  type Card = Tutor & {
    score: number;
    reasons: string[];
    summary: string;
    matched: Reason[];
    missed: Reason[];
  };
  const groups = { exact: [] as Card[], city: [] as Card[], subject: [] as Card[] };
  const counts = { exact: 0, city: 0, subject: 0 };
  function add(key: keyof typeof groups, t: Card) {
    counts[key]++;
    const l = groups[key];
    l.push(t);
    l.sort(
      (a, b) => b.score - a.score || b.rating - a.rating || b.reviews - a.reviews || a.id - b.id,
    );
    if (l.length > (key === 'exact' ? 12 : 3)) l.pop();
  }
  for await (const source of candidates(c, user)) {
    const list = source.map((t) => tutorPrice(t, c.subjectIds, true));
    const scores = new Map(content.rank(c, list).map((r) => [r.id, r]));
    for (const t of list) {
      const fails = hard.filter((k) => !exact(c, t, k));
      if (fails.length > 1 || fails.some((k) => k !== 'subject' && k !== 'city')) continue;
      // Same locality is an alternative only if the user also requested a subject.
      // Never suggest completely unrelated subjects for a city-free IELTS query.
      const key = fails.includes('subject') ? 'subject' : fails.includes('city') ? 'city' : 'exact';
      if (key === 'subject' && !c.city && !(exam && examAffinity(t, exam) === 1)) continue;
      if (key === 'city' && !present(c, 'subject')) continue;
      const r = scores.get(t.id)!,
        ex = explain(c, t);
      const missed = ex.missed.filter((v) => v.key !== 'subject' && v.key !== 'city');
      const matched = ex.matched.filter((v) => v.key !== 'subject' && v.key !== 'city');
      for (const k of selected.filter((k) => k === 'subject' || k === 'city')) {
        if (exact(c, t, k))
          matched.unshift({
            key: k,
            text:
              k === 'city'
                ? 'Ở ' + t.city
                : exam
                  ? 'Hồ sơ có khai báo ' + exam
                  : 'Dạy ' +
                    t.subjects
                      .filter((_, i) => c.subjectIds?.includes(t.subjectIds[i]))
                      .join(' và '),
          });
        else missed.push(extraReason(c, t, k));
      }
      const reasons = matched.map((r) => r.text);
      add(key, { ...t, score: r.score, summary: reasons.join(' · '), reasons, matched, missed });
    }
  }
  const requested = label(c, meta);
  const alternatives = groups.exact.length
    ? []
    : [
        ...(groups.city.length
          ? [{ label: 'Đúng môn, khác khu vực', items: groups.city, total: counts.city }]
          : []),
        ...(groups.subject.length
          ? [
              {
                label:
                  exam && !c.city
                    ? 'Tiếng Anh liên quan, chưa xác nhận chuyên ' + exam
                    : 'Cùng khu vực, chưa đúng môn hoặc mục tiêu',
                items: groups.subject,
                total: counts.subject,
              },
            ]
          : []),
      ];
  const answer = groups.exact.length
    ? 'Mình tìm thấy ' + counts.exact + ' gia sư khớp tiêu chí chính: ' + requested + '.'
    : 'Chưa có gia sư đáp ứng đủ: ' +
      requested +
      '. ' +
      (alternatives.length
        ? 'Dưới đây là lựa chọn gần nhất. Mỗi hồ sơ ghi rõ tiêu chí chưa khớp; mình không đổi yêu cầu của bạn.'
        : 'Mình chưa tìm thấy lựa chọn gần phù hợp mà vẫn giữ các điều kiện còn lại. Bạn có thể nói tiêu chí nào có thể thay đổi.');
  return {
    answer,
    items: groups.exact.slice(0, 3),
    total: counts.exact,
    criteria: c,
    alternatives,
    links: [
      {
        label: 'Mở bộ tiêu chí đã nhận diện',
        to: '/recommend?' + new URLSearchParams({ criteria: JSON.stringify(c) }).toString(),
      },
    ],
    suggestions: [],
    source: 'search' as const,
  };
}
