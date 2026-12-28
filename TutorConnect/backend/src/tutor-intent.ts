import { normalize, type Criteria, type Tutor } from './domain.js';

export type Exam = 'IELTS' | 'TOEIC';
export const examIntent = (value: string | undefined): Exam | undefined => {
  const text = normalize(value || '');
  if (/\b(?:ielts|ielst|iltes|ielt)\b/.test(text)) return 'IELTS';
  if (/\btoeic\b/.test(text)) return 'TOEIC';
};
const english = (s: string) => /\b(?:tieng anh|anh van|english)\b/.test(normalize(s));
const hasOwnExam = (s: string, exam: Exam) =>
  normalize(s)
    .split(/\s*[/|,]\s*/)
    .every((chunk) => new RegExp('\\b' + exam.toLowerCase() + '\\b').test(chunk)) &&
  !/\b(ielts\s+(?:va|and)\s+toeic|toeic\s+(?:va|and)\s+ielts)\b/.test(normalize(s));
/** 2: named specialization; 1: related English catalog listing; 0: no reliable catalog signal. */
export function examAffinity(t: Tutor, exam: Exam): 0 | 1 | 2 {
  const subject = t.subjects,
    hasExam = subject.some((s) => /\b(ielts|toeic)\b/.test(normalize(s))),
    hasEnglish = subject.some(english);
  const term = exam.toLowerCase(),
    other = exam === 'IELTS' ? 'toeic' : 'ielts';
  const teachingText = (str: string) => normalize(str).replace(/(\d)\.(?=\d)/g, '$1-');
  const headline = teachingText(t.headline),
    bio = teachingText(t.bio),
    goals = normalize(t.goals.join(' '));
  const descriptor = headline + ' ' + bio + ' ' + goals;
  const pattern = (x: string) => new RegExp(x, 'i');
  const instruction =
    '(?:day|luyen|on thi|chuyen|huong dan|chuong trinh|khoa hoc|lop|hoc vien|lo trinh|writing|speaking|listening|reading)';
  const denied =
    pattern(
      '\\b(?:khong(?: co)?(?: tung)?|chua tung|chua co kinh nghiem) (?:day|nhan|luyen|on)(?: (?:thi|mon))* ' +
        term +
        '\\b',
    ).test(descriptor) ||
    pattern('\\bchi (?:day|nhan|luyen)(?: thi)? ' + other + '\\b').test(descriptor);
  const named = pattern('\\b' + term + '\\b');
  const declared =
    named.test(goals) ||
    pattern(
      '(?:\\b' +
        instruction +
        '\\b[^.!?;]{0,36}\\b' +
        term +
        '\\b|\\b' +
        term +
        '\\b[^.!?;]{0,45}\\b' +
        instruction +
        '\\b)',
    ).test(headline + '; ' + bio);
  if (
    !denied &&
    (subject.some((s) => hasOwnExam(s, exam)) || ((hasExam || hasEnglish) && declared))
  )
    return 2;
  if (hasEnglish || hasExam) return 1;
  return 0;
}
export type CatalogMeta = {
  subjects: { id: number; name: string }[];
  grades: { id: number; name: string }[];
  cities: string[];
};
const aliases: Record<string, string[]> = {
  toan: ['toan hoc', 'math', 'maths'],
  'vat ly': ['ly', 'vat li', 'physics'],
  'hoa hoc': ['hoa', 'chemistry'],
  'sinh hoc': ['sinh', 'biology'],
  'ngu van': ['van', 'van hoc'],
  'tieng anh': ['anh van', 'english', 'mon anh', 'hoc anh', 'day anh'],
  'lich su': ['mon su', 'day su', 'hoc su', 'history'],
  'dia ly': ['dia li', 'mon dia', 'day dia', 'geography'],
  'tin hoc': ['mon tin', 'lap trinh', 'scratch', 'python', 'coding'],
};
const has = (word: string, text: string) =>
  new RegExp(
    '(?:^|[^a-z0-9])' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^a-z0-9])',
    'i',
  ).test(text);
export const tutorSearchCue = (s: string) =>
  /\b(?:(?:tim|goi y|chon|kiem|can|muon|thue)(?: \w+){0,6} (?:gia su|nguoi day|thay day|co day)|(?:gia su|nguoi day) (?:day|mon|o|tai|nao|phu hop)|(?:can|muon|tim|luyen|on|day|hoc) (?:hoc )?(?:ielts|ielst|toeic|toan|tieng anh|tin hoc|vat ly|hoa hoc|ngu van|lop [1-9]))\b/.test(
    s,
  );
export const followUpCue = (s: string) =>
  /^(?:(?:va |con |the |vay |doi sang |sang )?(?:hoc |day )?(?:online|offline|truc tuyen|truc tiep|tai nha|o |tai |duoi |toi da |khong qua |ngan sach |buoi |sang |chieu |toi |thu |lop |ielts|toeic)|(?:uu tien|chi|bat buoc|them|bot|bo|khong can|khong gioi han|dau cung duoc)\b)/.test(
    s,
  ) || /^\d{2,3}\s*(?:k\b|nghin\b|ngan\b|[., ]\d{3})/.test(s);
const nice = (s: string) =>
  normalize(s)
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
export function readTutorIntent(message: string, meta: CatalogMeta, previous?: Criteria) {
  const text = normalize(message).replace(/\s+/g, ' '),
    c: Criteria = { ...previous };
  const retain = new Set(c.must || []);
  const edited = new Set<string>();
  const toggle = (k: string, required = true) => {
    edited.add(k);
    if (required) retain.add(k);
    else retain.delete(k);
  };
  const remove = (k: string, key: keyof Criteria) => {
    delete c[key];
    edited.add(k);
    retain.delete(k);
  };
  const tidy = nice(text);
  const city =
    [...meta.cities].sort((a, b) => b.length - a.length).find((city) => has(nice(city), tidy)) ||
    (/\b(?:hcm|tphcm|sai gon)\b/.test(tidy) ? 'TP. Hồ Chí Minh' : undefined);
  // A locality like Biên Hòa is not evidence the user requested Chemistry.
  const subjectText = city
    ? ' ' + tidy.replace(new RegExp('(?:^| )' + nice(city) + '(?: |$)', 'g'), ' ') + ' '
    : text;
  const e = examIntent(text),
    mentionedExam = meta.subjects.filter(
      (s) => has(normalize(s.name), text) && /ielts|toeic/.test(normalize(s.name)),
    );
  const subjects = meta.subjects.filter((s) => {
    const name = normalize(s.name);
    return (
      !/\b(?:ielts|toeic)\b/.test(name) &&
      [name, ...(aliases[name] || [])].some((term) => has(term, subjectText))
    );
  });
  if (subjects.length || e || mentionedExam.length) {
    c.subjectIds = [
      ...new Set(
        [
          ...subjects,
          ...(e
            ? meta.subjects.filter(
                (s) => english(s.name) || has(e.toLowerCase(), normalize(s.name)),
              )
            : mentionedExam),
        ].map((s) => s.id),
      ),
    ];
    if (!c.subjectIds.length) delete c.subjectIds;
    c.goal = e || undefined;
    toggle('subject');
    if (e) edited.add('exam');
  }
  const gradeFull = [...meta.grades]
    .sort((a, b) => b.name.length - a.name.length)
    .find((g) => has(normalize(g.name), text));
  const grade =
    gradeFull ||
    meta.grades.find(
      (g) => normalize(g.name) === 'lop ' + text.match(/\blop\s*(1[0-2]|[1-9])\b/)?.[1],
    );
  if (grade) {
    c.gradeId = grade.id;
    toggle('grade');
  }
  if (city) {
    c.city = city;
    toggle('city');
  }
  if (!/\b(?:ca|hoac) (?:hoc )?(?:online|offline|truc tiep|truc tuyen)\b/.test(text)) {
    if (/\b(?:khong (?:hoc )?(?:online|truc tuyen)|offline|truc tiep|tai nha|o nha)\b/.test(text)) {
      c.mode = 'offline';
      toggle('mode');
    } else if (/\b(?:online|truc tuyen)\b/.test(text)) {
      c.mode = 'online';
      toggle('mode');
    }
  } else remove('mode', 'mode');
  const currency = text.match(/\b(\d{1,4})\s*(?:k\b|nghin\b|ngan\b)/)?.[1];
  const quoted = text.match(/\b(\d{1,3}(?:[., ]\d{3})+|\d{5,9})\s*(?:vnd|dong|d)?\b/)?.[1];
  const million = text.match(/\b(\d{1,2})(?:[,.](\d{1,3}))?\s*(?:trieu|tr)\b/);
  const money = million
    ? Math.round(Number(million[1] + '.' + (million[2] || '0')) * 1000000)
    : currency
      ? Number(currency) * 1000
      : quoted
        ? Number(quoted.replace(/\D/g, ''))
        : 0;
  if (money > 0 && money <= 100000000) {
    c.budget = money;
    toggle('budget');
  }
  if (/\b(?:bo|khong can|khong gioi han) (?:ngan sach|hoc phi|gia)\b/.test(text))
    remove('budget', 'budget');
  if (
    /\b(?:bo khu vuc|khong can (?:khu vuc|cung tinh)|(?:o |tai )?dau cung duoc|khong gioi han khu vuc)\b/.test(
      text,
    )
  )
    remove('city', 'city');
  const dayNum: Record<string, number> = {
    hai: 2,
    ba: 3,
    tu: 4,
    nam: 5,
    sau: 6,
    bay: 7,
    '2': 2,
    '3': 3,
    '4': 4,
    '5': 5,
    '6': 6,
    '7': 7,
    'chu nhat': 8,
    cn: 8,
  };
  const schedule: [string, string][] = [];
  for (const m of text.matchAll(
    /\b(sang|chieu|toi)\s+(?:(?:thu\s*|t\s*)?(hai|ba|tu|nam|sau|bay|[2-7]|chu nhat|cn))\b/g,
  ))
    schedule.push([m[1], m[2]]);
  for (const m of text.matchAll(
    /\b(?:(?:thu|t)\s*(hai|ba|tu|nam|sau|bay|[2-7])|(chu nhat|cn))[, ]+(?:buoi )?(sang|chieu|toi)\b/g,
  ))
    schedule.push([m[3], m[1] ?? m[2]]);
  if (schedule.length) {
    const slot = { sang: 'morning', chieu: 'afternoon', toi: 'evening' } as const;
    c.availability = [
      ...new Map(
        schedule.map(([s, d]) => [s + d, { day: dayNum[d], slot: slot[s as keyof typeof slot] }]),
      ).values(),
    ];
    toggle('availability', !/\buu tien\b/.test(text));
  }
  if (/\b(?:bo|khong can|khong gioi han) (?:khung gio|lich)\b/.test(text))
    remove('availability', 'availability');
  c.must = [...retain];
  // An unrecognized locality must not disappear and turn a partial result into an exact one.
  const possibleLocality = text.match(
    /\b(?:o|tai|khu vuc|tinh|thanh pho)\s+(?!nha\b|dau\b|day\b|tren\b|truong\b|lop\b)[a-z]/,
  );
  const unknownCity = !city && !edited.has('city') && !!possibleLocality;
  return { criteria: c, edited, unknownCity };
}
