import { rows } from './db.js';
import { type Criteria, type Tutor } from './domain.js';
import { eligibleOrder } from './personalization.js';
import type { MustKey } from './matching.js';
export const tutorProjection =
  'SELECT t.*, u.FullName, EXISTS(SELECT 1 FROM profile_images im WHERE im.UserID=t.UserID) HasAvatar FROM tutors t JOIN users u ON u.UserID=t.UserID';
import { tutorPrice } from './subject-pricing.js';
const marks = (n: number) => Array(n).fill('?').join(',');
function groupByTutor(rows: Record<string, any>[]) {
  const grouped = new Map<number, Record<string, any>[]>();
  for (const row of rows) {
    const group = grouped.get(row.TutorID);
    if (group) group.push(row);
    else grouped.set(row.TutorID, [row]);
  }
  return grouped;
}
export async function enrichTutors(src: Record<string, any>[], uid?: number): Promise<Tutor[]> {
  if (!src.length) return [];
  const keys = src.map((q) => q.TutorID),
    part = ' IN (' + marks(keys.length) + ')';
  const [ss, gs, aa, ff, vd, md] = await Promise.all([
    rows(
      'SELECT ts.TutorID,ts.HourlyRate,s.SubjectID,s.SubjectName FROM tutor_subjects ts JOIN subjects s ON s.SubjectID=ts.SubjectID WHERE ts.TutorID' +
        part +
        ' ORDER BY s.SubjectName',
      keys,
    ),
    rows(
      'SELECT tg.TutorID,g.GradeID,g.GradeName FROM tutor_grades tg JOIN grade_levels g ON g.GradeID=tg.GradeID WHERE tg.TutorID' +
        part +
        ' ORDER BY g.SortOrder,g.GradeID',
      keys,
    ),
    rows(
      'SELECT TutorID,DayOfWeek day,Slot slot FROM tutor_availability WHERE TutorID' +
        part +
        ' ORDER BY DayOfWeek,Slot',
      keys,
    ),
    uid
      ? rows('SELECT TutorID FROM favorites WHERE UserID=? AND TutorID' + part, [uid, ...keys])
      : Promise.resolve([]),
    rows(
      "SELECT TutorID,SUM(Kind='id_card') idc,SUM(Kind IN ('degree','certificate','student_card')) qual FROM tutor_documents WHERE Status='verified' AND TutorID" +
        part +
        ' GROUP BY TutorID',
      keys,
    ),
    rows(
      "SELECT TutorID,COUNT(*) n FROM tutor_media WHERE Status='approved' AND Visibility='public' AND TutorID" +
        part +
        ' GROUP BY TutorID',
      keys,
    ),
  ]);
  const subjectsByTutor = groupByTutor(ss),
    gradesByTutor = groupByTutor(gs),
    slotsByTutor = groupByTutor(aa);
  const favoriteIds = new Set(ff.map((x) => x.TutorID));
  const verifiedIds = new Set(
    vd.filter((x) => Number(x.idc) > 0 && Number(x.qual) > 0).map((x) => x.TutorID),
  );
  const mediaCounts = new Map(md.map((x) => [x.TutorID, Number(x.n)]));
  return src.map((r) =>
    tutorPrice({
      id: r.TutorID,
      name: r.FullName,
      avatar: r.HasAvatar ? '/api/avatars/' + r.UserID : null,
      headline: r.Headline || '',
      bio: r.Bio || '',
      education: r.Education || '',
      city: r.City || '',
      district: r.District || '',
      mode: r.TeachingMode,
      price: Number(r.HourlyRate),
      subjectRates: (subjectsByTutor.get(r.TutorID) ?? []).map((x) => ({
        subjectId: x.SubjectID,
        rate: Number(x.HourlyRate ?? r.HourlyRate),
        override: x.HourlyRate === null ? null : Number(x.HourlyRate),
      })),
      rating: Number(r.AvgRating),
      reviews: r.ReviewCount,
      experience: r.ExperienceYears,
      views: r.ViewCount,
      approved: r.Status === 'approved',
      subjectIds: (subjectsByTutor.get(r.TutorID) ?? []).map((x) => x.SubjectID),
      gradeIds: (gradesByTutor.get(r.TutorID) ?? []).map((x) => x.GradeID),
      subjects: (subjectsByTutor.get(r.TutorID) ?? []).map((x) => x.SubjectName),
      grades: (gradesByTutor.get(r.TutorID) ?? []).map((x) => x.GradeName),
      availability: (slotsByTutor.get(r.TutorID) ?? []).map((x) => ({ day: x.day, slot: x.slot })),
      favorite: favoriteIds.has(r.TutorID),
      verified: verifiedIds.has(r.TutorID),
      mediaCount: mediaCounts.get(r.TutorID) ?? 0,
      goals: (r.Goals || '').split('|').filter(Boolean),
    }),
  );
}

export const RECOMMENDATION_POOL_LIMIT = 300;

export class TutorCandidateRepository {
  async findPool(c: Criteria, must: MustKey[], uid?: number) {
    const prefilter = eligibleOrder(c, must);
    const records = await rows(
      tutorProjection +
        " WHERE t.Status='approved' AND u.IsActive=1 ORDER BY " +
        prefilter.sql +
        't.ViewCount DESC,t.TutorID LIMIT ' +
        (RECOMMENDATION_POOL_LIMIT + 1),
      prefilter.args,
    );
    const tutors = await enrichTutors(records.slice(0, RECOMMENDATION_POOL_LIMIT), uid);
    return {
      tutors: tutors.map((t) => tutorPrice(t, c.subjectIds, true)),
      truncated: records.length > RECOMMENDATION_POOL_LIMIT,
    };
  }
}
