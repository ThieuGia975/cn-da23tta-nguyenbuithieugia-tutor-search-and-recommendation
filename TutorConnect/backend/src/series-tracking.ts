import { Router } from 'express';
import { gate } from './auth.js';
import { rows } from './db.js';
import { HttpError, type User } from './domain.js';
import { idSchema } from './catalog.js';
import { displayedStatusSql, expiredHoldSql, isoUtc } from './booking-holds.js';

const pageSize = 20;
type Phase = 'pending' | 'accepted' | 'completed' | 'expired' | 'cancelled' | 'rejected';
type Session = {
  id: number;
  subject: string;
  date: string | null;
  time: string | null;
  status: Phase;
  holdExpiresAt: string | null;
  holdExpiredAt: string | null;
};
type Series = {
  id: number;
  tutorId: number;
  tutorName: string;
  studentName: string;
  weeks: number;
  pricePerLesson: number;
  firstDate: string | null;
  sessions: Session[];
  counts: Record<Phase, number>;
};
export async function trackedSeries(u: User, exact?: number, before?: number) {
  const owner = u.role === 'student' ? 's.StudentID=?' : 't.UserID=?';
  const where = owner + (exact ? ' AND s.SeriesID=?' : before ? ' AND s.SeriesID<?' : '');
  const args = [u.id, ...(exact ? [exact] : before ? [before] : []), exact ? 1 : pageSize + 1];
  const found = await rows(
    `WITH chosen AS (
  SELECT s.SeriesID,s.TutorID,s.StudentID,s.Weeks,s.Price,s.FirstDate,u.FullName tutorName
  FROM lesson_series s JOIN tutors t ON t.TutorID=s.TutorID JOIN users u ON u.UserID=t.UserID
  WHERE ${where} ORDER BY s.SeriesID DESC LIMIT ?
 )
 SELECT c.SeriesID id,c.TutorID tutorId,c.Weeks weeks,c.Price pricePerLesson,c.FirstDate firstDate,c.tutorName,student.FullName studentName,
 r.RequestID bookingId,m.SubjectName subject,r.LessonDate date,LEFT(r.LessonTime,5) time,
 ${displayedStatusSql()} status,${expiredHoldSql()} expired,r.HoldUntilUtc holdExpiresAt,r.HoldExpiredUtc holdExpiredAt
 FROM chosen c JOIN users student ON student.UserID=c.StudentID LEFT JOIN lesson_plan_items p ON p.SeriesID=c.SeriesID
 LEFT JOIN tutor_requests r ON r.RequestID=p.RequestID LEFT JOIN subjects m ON m.SubjectID=r.SubjectID
 ORDER BY c.SeriesID DESC,r.RequestID`,
    args,
  );
  const groups = new Map<number, Series>();
  for (const r of found) {
    let g = groups.get(r.id);
    if (!g) {
      g = {
        id: r.id,
        tutorId: r.tutorId,
        tutorName: r.tutorName,
        studentName: r.studentName,
        weeks: r.weeks,
        pricePerLesson: Number(r.pricePerLesson),
        firstDate: r.firstDate,
        sessions: [],
        counts: { pending: 0, accepted: 0, completed: 0, expired: 0, cancelled: 0, rejected: 0 },
      };
      groups.set(r.id, g);
    }
    if (!r.bookingId) continue;
    const status: Phase = r.expired ? 'expired' : (r.status as Phase);
    g.counts[status]++;
    g.sessions.push({
      id: r.bookingId,
      subject: r.subject || 'Buổi học',
      date: r.date,
      time: r.time,
      status,
      holdExpiresAt: isoUtc(r.holdExpiresAt),
      holdExpiredAt: isoUtc(r.holdExpiredAt),
    });
  }
  const list = [...groups.values()];
  if (exact) {
    if (!list[0]) throw new HttpError(404, 'Không tìm thấy gói học.');
    return { items: list, next: null };
  }
  const page = list.slice(0, pageSize);
  return { items: page, next: list.length > pageSize ? page.at(-1)!.id : null };
}
export const seriesTrackingRouter = Router();
const members = gate('student', 'tutor');
seriesTrackingRouter.get('/lesson-series', members, async (q, r) => {
  r.json(
    await trackedSeries(
      r.locals.user as User,
      undefined,
      q.query.before === undefined ? undefined : idSchema.parse(q.query.before),
    ),
  );
});
seriesTrackingRouter.get('/lesson-series/:id', members, async (q, r) => {
  r.json(await trackedSeries(r.locals.user as User, idSchema.parse(q.params.id)));
});
