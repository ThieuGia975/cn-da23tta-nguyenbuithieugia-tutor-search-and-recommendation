import { rows, one } from './db.js';
import { displayedStatusSql } from './booking-holds.js';
const months = (n: number) => {
  const vn = new Date(Date.now() + 7 * 3600000);
  return Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth() - (n - 1 - i), 1))
      .toISOString()
      .slice(0, 7),
  );
};
const fill = (keys: string[], data: any[], f = 'n') =>
  keys.map((k) => Number(data.find((x) => x.m === k)?.[f] || 0));
export async function analytics() {
  const ms = months(6),
    from = ms[0] + '-01';
  const [req, done, users, rev, status, subjects, tutors, ratings, queues, funnel, recent, totals] =
    await Promise.all([
      rows(
        "SELECT DATE_FORMAT(CreatedAt,'%Y-%m') m,COUNT(*) n FROM tutor_requests WHERE CreatedAt>=? GROUP BY m",
        [from],
      ),
      rows(
        "SELECT DATE_FORMAT(LessonDate,'%Y-%m') m,COUNT(*) n FROM tutor_requests WHERE Status='completed' AND LessonDate>=? GROUP BY m",
        [from],
      ),
      rows(
        "SELECT DATE_FORMAT(CreatedAt,'%Y-%m') m,SUM(Role='student') s,SUM(Role='tutor') t FROM users WHERE CreatedAt>=? GROUP BY m",
        [from],
      ),
      rows(
        "SELECT DATE_FORMAT(PaidAt,'%Y-%m') m,SUM(AmountVnd) n FROM booking_payments WHERE Status='paid' AND PaidAt>=? GROUP BY m",
        [from],
      ).catch(() => []),
      rows(
        'SELECT ' +
          displayedStatusSql('r') +
          ' AS status,COUNT(*) n FROM tutor_requests r GROUP BY 1',
      ),
      rows(
        'SELECT s.SubjectName name,COUNT(*) n FROM tutor_requests r JOIN subjects s ON s.SubjectID=r.SubjectID GROUP BY s.SubjectID,s.SubjectName ORDER BY n DESC LIMIT 6',
      ),
      rows(
        "SELECT t.TutorID id,u.FullName name,t.AvgRating rating,t.ReviewCount reviews,COUNT(r.RequestID) completed FROM tutors t JOIN users u ON u.UserID=t.UserID LEFT JOIN tutor_requests r ON r.TutorID=t.TutorID AND r.Status='completed' WHERE t.Status='approved' GROUP BY t.TutorID,u.FullName,t.AvgRating,t.ReviewCount ORDER BY completed DESC,t.AvgRating DESC LIMIT 5",
      ),
      rows('SELECT Rating r,COUNT(*) n FROM reviews WHERE IsVisible=1 GROUP BY Rating'),
      one(
        "SELECT (SELECT COUNT(*) FROM tutors WHERE Status='pending') tutorsPending,(SELECT COUNT(*) FROM tutor_documents WHERE Status='pending') docsPending,(SELECT COUNT(*) FROM tutor_media WHERE Status='pending') mediaPending,(SELECT COUNT(*) FROM review_reports WHERE Status='open') reportsOpen",
      ),
      one(
        "SELECT COUNT(*) total,SUM(Status IN ('accepted','completed')) accepted,SUM(Status='completed') completed,(SELECT COUNT(*) FROM reviews) reviewed FROM tutor_requests",
      ),
      rows(
        'SELECT a.AuditID id,a.Action action,a.TargetType targetType,a.TargetID targetId,a.Detail detail,a.CreatedAt createdAt,u.FullName admin FROM admin_audit a JOIN users u ON u.UserID=a.AdminID ORDER BY a.AuditID DESC LIMIT 12',
      ),
      one(
        "SELECT (SELECT COUNT(*) FROM users WHERE Role='student') students,(SELECT COUNT(*) FROM tutors WHERE Status='approved') tutors,(SELECT COALESCE(SUM(AmountVnd),0) FROM booking_payments WHERE Status='paid') revenue,(SELECT ROUND(AVG(Rating),2) FROM reviews WHERE IsVisible=1) avgRating,(SELECT COUNT(*) FROM reviews WHERE IsVisible=0) hidden",
      ).catch(() => ({ students: 0, tutors: 0, revenue: 0, avgRating: 0, hidden: 0 })),
    ]);
  const n = (v: any) => Number(v || 0);
  return {
    months: ms,
    bookings: fill(ms, req),
    completed: fill(ms, done),
    newStudents: fill(ms, users, 's'),
    newTutors: fill(ms, users, 't'),
    revenue: fill(ms, rev),
    status: status.map((x) => ({ status: x.status, n: n(x.n) })),
    subjects: subjects.map((x) => ({ name: x.name, n: n(x.n) })),
    topTutors: tutors.map((x) => ({ ...x, completed: n(x.completed), rating: Number(x.rating) })),
    ratings: [5, 4, 3, 2, 1].map((r) => ({ rating: r, n: n(ratings.find((x) => x.r === r)?.n) })),
    queues: {
      tutorsPending: n(queues?.tutorsPending),
      docsPending: n(queues?.docsPending),
      mediaPending: n(queues?.mediaPending),
      reportsOpen: n(queues?.reportsOpen),
    },
    funnel: [
      { label: 'Yêu cầu học', n: n(funnel?.total) },
      { label: 'Được nhận dạy', n: n(funnel?.accepted) },
      { label: 'Đã hoàn thành', n: n(funnel?.completed) },
      { label: 'Có đánh giá', n: n(funnel?.reviewed) },
    ],
    totals: {
      students: n(totals?.students),
      tutors: n(totals?.tutors),
      revenue: n(totals?.revenue),
      avgRating: Number(totals?.avgRating || 0),
      hiddenReviews: n(totals?.hidden),
    },
    recent,
    paymentNote: 'Doanh thu tính từ giao dịch ở chế độ thử nghiệm, chưa phải tiền thật.',
  };
}
