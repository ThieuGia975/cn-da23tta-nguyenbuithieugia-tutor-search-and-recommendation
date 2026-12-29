import type { Catalog, MustKey } from './api';

export type MarketEntry = {
  origin: string;
  subjectId?: number;
  gradeId?: number;
  mode?: 'online' | 'offline';
};
const id = (raw: string | null) => {
  const v = Number(raw);
  return Number.isInteger(v) && v > 0 && v <= 2147483647 ? v : undefined;
};
function chosen(query: URLSearchParams) {
  const mode = query.get('mode');
  return {
    subjectId: id(query.get('subjectId')),
    gradeId: id(query.get('gradeId')),
    mode: mode === 'online' || mode === 'offline' ? mode : undefined,
  } as const;
}
export function entryFromSearch(query: URLSearchParams): MarketEntry {
  const s = query.toString();
  return { origin: '/tutors' + (s ? '?' + s : ''), ...chosen(query) };
}
export function recommendationFromSearch(query: URLSearchParams) {
  const { subjectId, gradeId, mode } = chosen(query),
    city = query.get('city') || undefined,
    budget = Number(query.get('maxPrice')) || undefined;
  const must: MustKey[] = [];
  if (subjectId) must.push('subject');
  if (gradeId) must.push('grade');
  if (mode) must.push('mode');
  if (city) must.push('city');
  if (budget) must.push('budget');
  const criteria = { subjectIds: subjectId ? [subjectId] : [], gradeId, mode, city, budget, must };
  return must.length
    ? '/recommend?' + new URLSearchParams({ criteria: JSON.stringify(criteria) })
    : '/recommend';
}
const normalized = (name: string) => name.normalize('NFC').trim().toLocaleLowerCase('vi');
export function traVinhMathSearch(meta?: Catalog | null) {
  const subject = meta?.subjects.find((s) => ['toán', 'toán học'].includes(normalized(s.name)));
  const grade = meta?.grades.find((g) => normalized(g.name) === 'lớp 9');
  const city = meta?.cities?.find((c) => normalized(c) === 'trà vinh');
  return subject && grade && city
    ? '/tutors?' +
        new URLSearchParams({ subjectId: String(subject.id), gradeId: String(grade.id), city })
    : undefined;
}
