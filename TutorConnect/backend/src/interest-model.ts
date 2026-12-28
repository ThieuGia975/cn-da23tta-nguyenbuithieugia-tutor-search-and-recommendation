import type { Tutor } from './domain.js';
export type InterestAnchor = {
  id: number;
  saved: boolean;
  subjectIds: number[];
  gradeIds: number[];
  mode: string;
};
export function similarity(
  t: Tutor,
  anchors: InterestAnchor[],
): { points: number; reason: string | null } {
  let best = 0,
    reason: string | null = null;
  for (const anchor of anchors) {
    if (t.id === anchor.id) continue;
    const subjects = t.subjectIds.flatMap((id, i) =>
      anchor.subjectIds.includes(id) && t.subjects[i] ? [t.subjects[i]] : [],
    );
    if (!subjects.length) continue;
    const grade = t.gradeIds.some((x) => anchor.gradeIds.includes(x));
    const mode = t.mode === anchor.mode || t.mode === 'both' || anchor.mode === 'both';
    const score =
      (anchor.saved ? 10 : 7) + Math.min(3, subjects.length) * 4 + Number(grade) * 3 + Number(mode);
    if (score > best) {
      best = score;
      reason =
        'Cùng môn ' +
        subjects.slice(0, 2).join(' và ') +
        ' với gia sư bạn ' +
        (anchor.saved ? 'đã lưu.' : 'đã xem vào nhiều ngày.');
    }
  }
  return { points: best, reason };
}
