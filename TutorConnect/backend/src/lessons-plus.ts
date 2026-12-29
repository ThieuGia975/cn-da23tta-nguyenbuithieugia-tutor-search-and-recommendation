import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { PoolConnection } from 'mysql2/promise';
import { gate, readUser } from './auth.js';
import { db, one, rows, tx, write } from './db.js';
import { createBookingInTx, notify } from './bookings.js';
import { clean, idSchema } from './catalog.js';
import { dayFor, HttpError, vnInstant, type User } from './domain.js';
import { expiredHoldSql } from './booking-holds.js';
import { audit } from './audit.js';

const migrations = [
  `CREATE TABLE IF NOT EXISTS lesson_series (
 SeriesID INT AUTO_INCREMENT PRIMARY KEY,StudentID INT NOT NULL,TutorID INT NOT NULL,FirstDate DATE NOT NULL,
 LessonTime TIME NOT NULL,Weeks TINYINT NOT NULL,Price INT UNSIGNED NOT NULL,CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(StudentID) REFERENCES users(UserID) ON DELETE CASCADE,FOREIGN KEY(TutorID) REFERENCES tutors(TutorID) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS lesson_plan_items (
 RequestID INT PRIMARY KEY, SeriesID INT NULL, Kind ENUM('series','trial-free','trial-paid') NOT NULL,Price INT UNSIGNED NOT NULL,
 FOREIGN KEY(RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,FOREIGN KEY(SeriesID) REFERENCES lesson_series(SeriesID) ON DELETE SET NULL)`,
  `CREATE TABLE IF NOT EXISTS tutor_trial_settings (
 TutorID INT PRIMARY KEY,Mode ENUM('off','free','paid') NOT NULL DEFAULT 'off',Price INT UNSIGNED NOT NULL DEFAULT 0,
 FOREIGN KEY(TutorID) REFERENCES tutors(TutorID) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS lesson_trials (
 TutorID INT NOT NULL, StudentID INT NOT NULL, RequestID INT NOT NULL UNIQUE, PRIMARY KEY(TutorID,StudentID),
 FOREIGN KEY(TutorID) REFERENCES tutors(TutorID) ON DELETE CASCADE, FOREIGN KEY(StudentID) REFERENCES users(UserID) ON DELETE CASCADE,
 FOREIGN KEY(RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS lesson_disputes (
 RequestID INT PRIMARY KEY,ReporterID INT NOT NULL, Kind ENUM('no-show','late-cancel') NOT NULL,
 Status ENUM('open','resolved','dismissed') NOT NULL DEFAULT 'open',Decision ENUM('student-no-show','tutor-no-show','late-cancel-confirmed','dismissed') NULL,
 AdminNote VARCHAR(900) NULL, AdminID INT NULL, CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, ResolvedAt TIMESTAMP NULL,
 INDEX idx_lesson_dispute_status(Status,CreatedAt),
 FOREIGN KEY(RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,
 FOREIGN KEY(ReporterID) REFERENCES users(UserID) ON DELETE CASCADE, FOREIGN KEY(AdminID) REFERENCES users(UserID) ON DELETE SET NULL)`,
  `CREATE TABLE IF NOT EXISTS lesson_dispute_notes (
 RequestID INT NOT NULL, UserID INT NOT NULL, Evidence VARCHAR(1600) NOT NULL,
 UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY(RequestID,UserID),
 FOREIGN KEY(RequestID) REFERENCES lesson_disputes(RequestID) ON DELETE CASCADE, FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS lesson_review_replies (
 ReviewID INT PRIMARY KEY, AuthorID INT NOT NULL, Body VARCHAR(1000) NOT NULL,
 UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(ReviewID) REFERENCES reviews(ReviewID) ON DELETE CASCADE, FOREIGN KEY(AuthorID) REFERENCES users(UserID) ON DELETE CASCADE)`,
];
export async function ensureLessonsPlus() {
  for (const migration of migrations)
    await db.query(migration + ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
}
const actor = (res: Response) => res.locals.user as User;
const id = (q: Request) => idSchema.parse(q.params.id);
const slot = z.object({
  tutorId: idSchema,
  subjectId: idSchema,
  gradeId: idSchema.nullish(),
  childId: idSchema.nullish(),
  expectedPrice: z.number().int().min(0).max(100000000).optional(),
  mode: z.enum(['online', 'offline']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  message: clean(1000).optional(),
});
type Slot = z.infer<typeof slot>;
function seriesDates(date: string, weeks: number) {
  dayFor(date);
  const base = Date.parse(date + 'T12:00:00Z');
  return Array.from({ length: weeks }, (_, i) =>
    new Date(base + i * 7 * 86400000).toISOString().slice(0, 10),
  );
}
export { seriesDates };
async function canUseChild(u: User, childId: number | null | undefined, cx: PoolConnection) {
  if (!childId) return;
  // Child lookup must use the canonical parent-owned application records.
  if (
    !(await one(
      'SELECT 1 FROM family_children WHERE id=? AND guardian_id=? AND withdrawn_at IS NULL FOR UPDATE',
      [childId, u.id],
      cx,
    ))
  )
    throw new HttpError(404, 'Không tìm thấy hồ sơ người học.');
}
async function savePlan(u: User, p: Slot, weeks: number, trial = false) {
  const dates = seriesDates(p.date, weeks);
  if (
    vnInstant(dates[0], p.time) <= Date.now() ||
    vnInstant(dates.at(-1)!, p.time) > Date.now() + 90 * 86400000
  )
    throw new HttpError(400, 'Tất cả các buổi phải nằm trong 90 ngày sắp tới.');
  return tx(async (cx) => {
    // Same order as single booking and rescheduling: tutor, then student.
    const tutor = await one<{ userId: number; price: number }>(
      'SELECT UserID userId,HourlyRate price FROM tutors WHERE TutorID=? FOR UPDATE',
      [p.tutorId],
      cx,
    );
    if (!tutor) throw new HttpError(404, 'Không tìm thấy gia sư.');
    await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [u.id], cx);
    await canUseChild(u, p.childId, cx);
    const taught = await one<{ rate: number | null }>(
      'SELECT HourlyRate rate FROM tutor_subjects WHERE TutorID=? AND SubjectID=?',
      [p.tutorId, p.subjectId],
      cx,
    );
    if (!taught) throw new HttpError(400, 'Gia sư không dạy môn đã chọn.');
    let price = Number(taught.rate ?? tutor.price),
      kind = 'series',
      seriesId: number | null = null;
    if (trial) {
      const settings = await one<{ mode: string; price: number }>(
        'SELECT Mode mode,Price price FROM tutor_trial_settings WHERE TutorID=?',
        [p.tutorId],
        cx,
      );
      if (!settings || settings.mode === 'off')
        throw new HttpError(409, 'Gia sư chưa mở buổi học thử.');
      const old = await one(
        `SELECT r.RequestID id,${expiredHoldSql()} expired FROM lesson_trials l JOIN tutor_requests r ON r.RequestID=l.RequestID WHERE l.TutorID=? AND l.StudentID=?`,
        [p.tutorId, u.id],
        cx,
      );
      if (old && !old.expired)
        throw new HttpError(
          409,
          'Mỗi tài khoản chỉ có một yêu cầu học thử với cùng gia sư, trừ khi yêu cầu trước hết hạn giữ chỗ.',
        );
      if (old?.expired) await write('DELETE FROM lesson_trials WHERE RequestID=?', [old.id], cx);
      if (settings.mode === 'free') {
        kind = 'trial-free';
        price = 0;
      } else {
        kind = 'trial-paid';
        price = Number(settings.price);
      }
    } else {
      if (!Number.isSafeInteger(price) || price <= 0)
        throw new HttpError(409, 'Gia sư cần cập nhật giá trước khi nhận gói tuần.');
      seriesId = (
        await write(
          'INSERT INTO lesson_series(StudentID,TutorID,FirstDate,LessonTime,Weeks,Price) VALUES (?,?,?,?,?,?)',
          [u.id, p.tutorId, p.date, p.time + ':00', weeks, price],
          cx,
        )
      ).insertId;
    }
    if (p.expectedPrice !== undefined && p.expectedPrice !== price)
      throw new HttpError(409, 'Mức phí vừa thay đổi. Hãy tải lại hồ sơ trước khi đặt lịch.');
    const bookingIds: number[] = [],
      deadlines: string[] = [];
    for (const date of dates) {
      let created: Record<string, any>;
      try {
        created = await createBookingInTx(u, { ...p, date }, cx, false, price);
      } catch (error) {
        if (error instanceof HttpError && error.status === 409)
          throw new HttpError(409, 'Chưa tạo lịch nào. Ngày ' + date + ': ' + error.message);
        throw error;
      }
      bookingIds.push(created.id);
      if (created.holdExpiresAt) deadlines.push(created.holdExpiresAt);
      await write(
        'INSERT INTO lesson_plan_items(RequestID,SeriesID,Kind,Price) VALUES (?,?,?,?)',
        [created.id, seriesId, kind, price],
        cx,
      );
      if (p.childId)
        await write(
          'INSERT INTO booking_children(request_id,child_id) VALUES (?,?)',
          [created.id, p.childId],
          cx,
        );
      if (trial)
        await write(
          'INSERT INTO lesson_trials(TutorID,StudentID,RequestID) VALUES (?,?,?)',
          [p.tutorId, u.id, created.id],
          cx,
        );
    }
    await notify(
      cx,
      tutor.userId,
      bookingIds[0],
      trial ? 'Bạn có yêu cầu học thử.' : 'Bạn có yêu cầu ' + weeks + ' buổi học hằng tuần.',
    );
    return {
      seriesId,
      bookingIds,
      dates,
      holdExpiresAt: deadlines.sort()[0] || null,
      pricePerLesson: price,
      totalPrice: price * weeks,
      kind,
    };
  });
}
type Session = {
  status: string;
  date: string | null;
  time: string | null;
  tutorUserId: number;
  studentId: number;
};
async function lesson(user: User, requestId: number, cx?: PoolConnection, lock = false) {
  if (
    lock &&
    !(await one(
      'SELECT RequestID FROM tutor_requests WHERE RequestID=? FOR UPDATE',
      [requestId],
      cx,
    ))
  )
    throw new HttpError(404, 'Không tìm thấy buổi học.');
  const item = await one<Session>(
    'SELECT r.Status status,r.LessonDate date,LEFT(r.LessonTime,5) time,t.UserID tutorUserId,r.StudentUserID studentId FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID WHERE r.RequestID=?',
    [requestId],
    cx,
  );
  if (
    !item ||
    (user.role !== 'admin' && user.id !== item.studentId && user.id !== item.tutorUserId)
  )
    throw new HttpError(404, 'Không tìm thấy buổi học.');
  return item;
}
const disputeFields =
  'RequestID bookingId, ReporterID reporterId, Kind kind, Status status, Decision decision, AdminNote adminNote, CreatedAt createdAt';
async function dispute(user: User, requestId: number) {
  await lesson(user, requestId);
  const item = await one('SELECT ' + disputeFields + ' FROM lesson_disputes WHERE RequestID=?', [
    requestId,
  ]);
  return {
    item: item || null,
    notes: item
      ? await rows(
          'SELECT n.UserID userId,u.Role role,n.Evidence evidence,n.UpdatedAt updatedAt FROM lesson_dispute_notes n JOIN users u ON u.UserID=n.UserID WHERE n.RequestID=?',
          [requestId],
        )
      : [],
  };
}
const evidenceInput = clean(1600).refine((x) => x.length >= 10);
async function reportIssue(u: User, requestId: number, raw: unknown) {
  const p = z
    .object({ kind: z.enum(['no-show', 'late-cancel']), evidence: evidenceInput })
    .parse(raw);
  await tx(async (cx) => {
    const r = await lesson(u, requestId, cx, true);
    if (r.status !== 'accepted' || !r.date || !r.time)
      throw new HttpError(409, 'Chỉ báo sự cố cho buổi học đã xác nhận, có ngày giờ.');
    const time = vnInstant(r.date, r.time),
      now = Date.now();
    if (p.kind === 'no-show' && (now < time + 15 * 60000 || now > time + 7 * 86400000))
      throw new HttpError(409, 'Chỉ báo vắng từ 15 phút sau giờ bắt đầu và trong vòng 7 ngày.');
    if (p.kind === 'late-cancel' && (now >= time || now < time - 12 * 3600000))
      throw new HttpError(409, 'Hủy muộn chỉ áp dụng trong 12 giờ trước khi bắt đầu.');
    if (await one('SELECT 1 FROM lesson_disputes WHERE RequestID=?', [requestId], cx))
      throw new HttpError(409, 'Buổi này đã có hồ sơ sự cố.');
    await write(
      'INSERT INTO lesson_disputes(RequestID,ReporterID,Kind) VALUES (?,?,?)',
      [requestId, u.id, p.kind],
      cx,
    );
    await write(
      'INSERT INTO lesson_dispute_notes(RequestID,UserID,Evidence) VALUES (?,?,?)',
      [requestId, u.id, p.evidence],
      cx,
    );
    if (p.kind === 'late-cancel')
      await write(
        "UPDATE tutor_requests SET Status='cancelled' WHERE RequestID=?",
        [requestId],
        cx,
      );
    await notify(
      cx,
      u.id === r.studentId ? r.tutorUserId : r.studentId,
      requestId,
      'Có báo cáo sự cố cho buổi học. Bạn có thể bổ sung tường trình.',
      'booking',
    );
  });
  return dispute(u, requestId);
}
async function submitEvidence(u: User, requestId: number, raw: unknown) {
  const { evidence } = z.object({ evidence: evidenceInput }).parse(raw);
  await tx(async (cx) => {
    await lesson(u, requestId, cx, true);
    if (
      !(await one(
        "SELECT 1 FROM lesson_disputes WHERE RequestID=? AND Status='open' FOR UPDATE",
        [requestId],
        cx,
      ))
    )
      throw new HttpError(409, 'Không có sự cố đang chờ xử lý.');
    await write(
      'INSERT INTO lesson_dispute_notes(RequestID,UserID,Evidence) VALUES (?,?,?) ON DUPLICATE KEY UPDATE Evidence=?',
      [requestId, u.id, evidence, evidence],
      cx,
    );
  });
  return dispute(u, requestId);
}
async function resolveIssue(u: User, requestId: number, raw: unknown) {
  const p = z
    .object({
      decision: z.enum(['student-no-show', 'tutor-no-show', 'late-cancel-confirmed', 'dismissed']),
      note: clean(900).refine((s) => s.length >= 10),
    })
    .parse(raw);
  await tx(async (cx) => {
    const r = await lesson(u, requestId, cx, true);
    const d = await one<{ kind: string }>(
      "SELECT Kind kind FROM lesson_disputes WHERE RequestID=? AND Status='open' FOR UPDATE",
      [requestId],
      cx,
    );
    if (!d) throw new HttpError(409, 'Sự cố không còn chờ xử lý.');
    if (
      p.decision !== 'dismissed' &&
      (d.kind === 'late-cancel') !== (p.decision === 'late-cancel-confirmed')
    )
      throw new HttpError(400, 'Kết luận không phù hợp loại sự cố.');
    await write(
      'UPDATE lesson_disputes SET Status=?,Decision=?,AdminNote=?,AdminID=?,ResolvedAt=CURRENT_TIMESTAMP WHERE RequestID=?',
      [p.decision === 'dismissed' ? 'dismissed' : 'resolved', p.decision, p.note, u.id, requestId],
      cx,
    );
    if (p.decision.endsWith('no-show') && r.status === 'accepted')
      await write(
        "UPDATE tutor_requests SET Status='cancelled' WHERE RequestID=?",
        [requestId],
        cx,
      );
    for (const who of [r.studentId, r.tutorUserId])
      await notify(
        cx,
        who,
        requestId,
        'Quản trị viên đã xử lý báo cáo sự cố. Xem kết luận trong yêu cầu học.',
        'booking',
      );
    await audit(cx, u.id, 'booking.dispute.resolve', 'booking', requestId, p.decision);
  });
  return dispute(u, requestId);
}
export const lessonsPlusRouter = Router();
const r = lessonsPlusRouter;
r.get('/lesson-children', gate('student'), async (_q, s) =>
  s.json(
    await rows(
      'SELECT id,nickname FROM family_children WHERE guardian_id=? AND withdrawn_at IS NULL ORDER BY id',
      [actor(s).id],
    ),
  ),
);
r.post('/lesson-series', gate('student'), async (q, s) => {
  const p = slot.extend({ weeks: z.number().int().min(2).max(12) }).parse(q.body);
  s.status(201).json(await savePlan(actor(s), p, p.weeks));
});
r.post('/lesson-trials', gate('student'), async (q, s) => {
  s.status(201).json(await savePlan(actor(s), slot.parse(q.body), 1, true));
});
r.get('/tutors/:id/trial', async (q, s) => {
  const tutor = await one(
    "SELECT COALESCE(p.Mode,'off') mode,COALESCE(p.Price,0) price FROM tutors t JOIN users u ON u.UserID=t.UserID LEFT JOIN tutor_trial_settings p USING (TutorID) WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",
    [id(q)],
  );
  if (!tutor) throw new HttpError(404, 'Không tìm thấy gia sư.');
  s.json(tutor);
});
r.get('/profile/trial-settings', gate('tutor'), async (_q, s) =>
  s.json(
    await one(
      "SELECT COALESCE(p.Mode,'off') mode,COALESCE(p.Price,0) price FROM tutors t LEFT JOIN tutor_trial_settings p USING(TutorID) WHERE t.UserID=?",
      [actor(s).id],
    ),
  ),
);
r.put('/profile/trial-settings', gate('tutor'), async (q, s) => {
  const p = z
    .object({
      mode: z.enum(['off', 'free', 'paid']),
      price: z.number().int().min(0).max(100000000),
    })
    .parse(q.body);
  if (p.mode === 'paid' && p.price < 1000)
    throw new HttpError(400, 'Học thử có phí cần nhập giá ít nhất 1.000 đ.');
  const price = p.mode === 'paid' ? p.price : 0;
  await tx(async (cx) => {
    const owner = await one(
      'SELECT TutorID id FROM tutors WHERE UserID=? FOR UPDATE',
      [actor(s).id],
      cx,
    );
    if (!owner) throw new HttpError(404, 'Không tìm thấy hồ sơ gia sư.');
    await write(
      'INSERT INTO tutor_trial_settings(TutorID,Mode,Price) VALUES (?,?,?) ON DUPLICATE KEY UPDATE Mode=?,Price=?',
      [owner.id, p.mode, price, p.mode, price],
      cx,
    );
  });
  s.json({ mode: p.mode, price });
});
r.get('/bookings/:id/dispute', gate('student', 'tutor'), async (q, s) =>
  s.json(await dispute(actor(s), id(q))),
);
r.post('/bookings/:id/dispute', gate('student', 'tutor'), async (q, s) =>
  s.status(201).json(await reportIssue(actor(s), id(q), q.body)),
);
r.put('/bookings/:id/dispute/evidence', gate('student', 'tutor'), async (q, s) =>
  s.json(await submitEvidence(actor(s), id(q), q.body)),
);
r.get('/admin/lesson-disputes', gate('admin'), async (_q, s) =>
  s.json(
    await rows(
      'SELECT ' +
        disputeFields +
        " FROM lesson_disputes ORDER BY (Status='open') DESC,CreatedAt DESC LIMIT 200",
    ),
  ),
);
r.get('/admin/lesson-disputes/:id', gate('admin'), async (q, s) =>
  s.json(await dispute(actor(s), id(q))),
);
r.patch('/admin/lesson-disputes/:id', gate('admin'), async (q, s) =>
  s.json(await resolveIssue(actor(s), id(q), q.body)),
);

r.get('/tutors/:id/review-replies', async (q, s) => {
  const uid = await readUser(q),
    tutor = await one(
      "SELECT t.UserID userId FROM tutors t JOIN users u ON t.UserID=u.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",
      [id(q)],
    );
  if (!tutor) throw new HttpError(404, 'Không tìm thấy gia sư.');
  const items = await rows(
    'SELECT p.ReviewID reviewId,p.Body body,p.UpdatedAt updatedAt FROM lesson_review_replies p JOIN reviews w USING(ReviewID) WHERE w.TutorID=? AND w.IsVisible=1 ORDER BY p.ReviewID DESC LIMIT 100',
    [id(q)],
  );
  s.json({ editable: uid?.role === 'tutor' && uid.id === tutor.userId, items });
});
r.put('/reviews/:id/reply', gate('tutor'), async (q, s) => {
  const { body } = z.object({ body: clean(1000).refine((x) => x.length >= 3) }).parse(q.body);
  await tx(async (cx) => {
    const review = await one(
      'SELECT w.ReviewID FROM reviews w JOIN tutors t ON w.TutorID=t.TutorID WHERE w.ReviewID=? AND t.UserID=? AND w.IsVisible=1 FOR UPDATE',
      [id(q), actor(s).id],
      cx,
    );
    if (!review) throw new HttpError(404, 'Không tìm thấy đánh giá hiển thị trong hồ sơ của bạn.');
    await write(
      'INSERT INTO lesson_review_replies (ReviewID,AuthorID,Body) VALUES (?,?,?) ON DUPLICATE KEY UPDATE Body=?',
      [id(q), actor(s).id, body, body],
      cx,
    );
  });
  s.json({ ok: true });
});
r.delete('/reviews/:id/reply', gate('tutor'), async (q, s) => {
  await write('DELETE FROM lesson_review_replies WHERE ReviewID=? AND AuthorID=?', [
    id(q),
    actor(s).id,
  ]);
  s.json({ ok: true });
});
