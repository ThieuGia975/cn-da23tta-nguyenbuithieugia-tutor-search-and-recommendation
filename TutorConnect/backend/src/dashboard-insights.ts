import { one, rows } from './db.js';

const vnOffset = 7 * 3600 * 1000,
  day = 86400000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export function reportingWeeks(instant = Date.now(), size = 8) {
  const date = new Date(instant + vnOffset);
  const today = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const monday = today - ((date.getUTCDay() + 6) % 7) * day;
  return Array.from({ length: size }, (_, i) => {
    const start = monday - (size - 1 - i) * 7 * day;
    return {
      start: iso(start),
      end: iso(start + 6 * day),
      fromSeconds: (start - vnOffset) / 1000,
      untilSeconds: (start + 7 * day - vnOffset) / 1000,
    };
  });
}
// CreatedAt/PaidAt are TIMESTAMPs; UNIX_TIMESTAMP(column) yields the instant
// regardless of the server zone. LessonDate is a local calendar date already.
function vietnamDay(column: 'CreatedAt' | 'PaidAt') {
  return `DATE(TIMESTAMPADD(SECOND,UNIX_TIMESTAMP(${column})+25200,'1970-01-01 00:00:00'))`;
}
type Entry = { day: string; n: number | string; s?: number | string; t?: number | string };
export async function dashboardInsights() {
  const periods = reportingWeeks();
  const [first, last] = [periods[0], periods.at(-1)!];
  const time = [first.fromSeconds, last.untilSeconds];
  const [bookings, completed, people, paid, ratings, regions] = await Promise.all([
    rows<Entry>(
      `SELECT ${vietnamDay('CreatedAt')} day,COUNT(*) n FROM tutor_requests WHERE CreatedAt>=FROM_UNIXTIME(?) AND CreatedAt<FROM_UNIXTIME(?) GROUP BY day`,
      time,
    ),
    rows<Entry>(
      "SELECT LessonDate day,COUNT(*) n FROM tutor_requests WHERE Status='completed' AND LessonDate BETWEEN ? AND ? GROUP BY LessonDate",
      [first.start, last.end],
    ),
    rows<Entry>(
      `SELECT ${vietnamDay('CreatedAt')} day,COUNT(*) n,SUM(Role='student') s,SUM(Role='tutor') t FROM users WHERE CreatedAt>=FROM_UNIXTIME(?) AND CreatedAt<FROM_UNIXTIME(?) AND Role IN ('student','tutor') GROUP BY day`,
      time,
    ),
    rows<Entry>(
      `SELECT ${vietnamDay('PaidAt')} day,SUM(AmountVnd) n FROM booking_payments WHERE Status='paid' AND PaidAt>=FROM_UNIXTIME(?) AND PaidAt<FROM_UNIXTIME(?) GROUP BY day`,
      time,
    ),
    one<{ n: number }>('SELECT COUNT(*) n FROM reviews WHERE IsVisible=1'),
    rows<{
      city: string;
      count: number;
    }>(`SELECT TRIM(t.City) city,COUNT(*) count FROM tutors t JOIN users u ON t.UserID=u.UserID
    WHERE t.Status='approved' AND u.IsActive=1 AND NULLIF(TRIM(t.City),'') IS NOT NULL
    GROUP BY TRIM(t.City) ORDER BY count DESC,city LIMIT 8`),
  ]);
  const count = (data: Entry[], start: string, end: string, key: 'n' | 's' | 't' = 'n') =>
    data.reduce((n, x) => (x.day >= start && x.day <= end ? n + Number(x[key] ?? 0) : n), 0);
  return {
    weeks: periods.map(({ start, end }) => ({
      start,
      end,
      requests: count(bookings, start, end),
      completed: count(completed, start, end),
      newStudents: count(people, start, end, 's'),
      newTutors: count(people, start, end, 't'),
      paidVnd: count(paid, start, end),
    })),
    timezone: 'Asia/Ho_Chi_Minh',
    totalRatings: Number(ratings?.n || 0),
    regions: regions.map((x) => ({ city: x.city, count: Number(x.count) })),
  };
}
