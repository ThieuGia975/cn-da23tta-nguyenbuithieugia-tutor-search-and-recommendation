import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { one, rows, tx, write } from './db.js';
import {
  BookingRequest,
  HttpError,
  weeklySlots,
  vnInstant,
  type Slot,
  type User,
} from './domain.js';
import { clean, idSchema } from './catalog.js';
import {
  blocksSlotSql,
  displayedStatusSql,
  duePendingSql,
  expiredHoldSql,
  holdMinutes,
  isoUtc,
  newHoldDeadlineSql,
} from './booking-holds.js';
import { busyNotes, overlapsBusy } from './busy.js';
const dateInput = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const timeInput = z.string().regex(/^\d{2}:\d{2}$/);
const bookingInput = z.object({
  tutorId: idSchema,
  subjectId: idSchema,
  gradeId: idSchema.nullish(),
  mode: z.enum(['online', 'offline']),
  date: dateInput,
  time: timeInput,
  message: clean(1000).optional(),
  expectedPrice: z.number().int().min(0).max(100000000).optional(),
});
const base = `SELECT r.RequestID id,r.TutorID tutorId,r.StudentUserID studentId,t.UserID tutorUserId,s.FullName studentName,u.FullName tutorName,r.SubjectID subjectId,m.SubjectName subjectName,r.GradeID gradeId,r.Status rawStatus,${displayedStatusSql()} status,r.HoldUntilUtc holdExpiresAt,r.HoldExpiredUtc holdExpiredAt,${expiredHoldSql()} holdExpired,r.Mode mode,r.LessonDate date,LEFT(r.LessonTime,5) time,COALESCE(r.Message,\'\') message,r.CreatedAt createdAt, EXISTS(SELECT 1 FROM reviews w WHERE w.RequestID=r.RequestID) hasReview,EXISTS(SELECT 1 FROM lesson_logs l WHERE l.RequestID=r.RequestID) hasLog,(SELECT p.ProposedBy FROM booking_reschedules p WHERE p.RequestID=r.RequestID AND p.Status=\'pending\' LIMIT 1) pendingProposer,(SELECT bm.MeetUrl FROM booking_meet bm WHERE bm.RequestID=r.RequestID) meetUrl,EXISTS(SELECT 1 FROM booking_children bc WHERE bc.request_id=r.RequestID) childLinked,lp.Kind lessonKind,lp.SeriesID seriesId,COALESCE(lp.Price,r.QuotedRate,t.HourlyRate) lessonPrice FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN subjects m ON m.SubjectID=r.SubjectID JOIN users u ON u.UserID=t.UserID JOIN users s ON s.UserID=r.StudentUserID LEFT JOIN lesson_plan_items lp ON lp.RequestID=r.RequestID`;
const cleanBooking = (r: Record<string, any>) => {
  const { tutorUserId, rawStatus, ...data } = r;
  void rawStatus;
  return {
    ...data,
    holdExpired: !!r.holdExpired,
    holdExpiresAt: isoUtc(r.holdExpiresAt),
    holdExpiredAt: isoUtc(r.holdExpiredAt),
    lessonPrice: r.lessonPrice == null ? null : Number(r.lessonPrice),
    id: Number(data.id),
    tutorId: Number(data.tutorId),
    hasReview: !!r.hasReview,
    hasLog: !!r.hasLog,
    pendingProposer: r.pendingProposer ?? null,
    meetUrl: r.meetUrl ?? null,
  };
};
async function booking(id: number, cx?: PoolConnection, lock = false) {
  if (
    lock &&
    !(await one('SELECT RequestID FROM tutor_requests WHERE RequestID=? FOR UPDATE', [id], cx))
  )
    return;
  return one(base + ' WHERE r.RequestID=?', [id], cx);
}
function authorize(u: User, r: Record<string, any> | undefined) {
  if (
    !r ||
    !(
      (u.role === 'student' && u.id === r.studentId) ||
      (u.role === 'tutor' && u.id === r.tutorUserId)
    )
  )
    throw new HttpError(404, 'Không tìm thấy yêu cầu học.');
  return r;
}
export async function getBookings(u: User, limit = 250, onlyId?: number) {
  const where: string[] = [],
    args: number[] = [];
  if (u.role !== 'admin') {
    where.push(u.role === 'tutor' ? 't.UserID=?' : 'r.StudentUserID=?');
    args.push(u.id);
  }
  if (onlyId) {
    where.push('r.RequestID=?');
    args.push(onlyId);
  }
  return (
    await rows(
      base +
        (where.length ? ' WHERE ' + where.join(' AND ') : '') +
        ' ORDER BY r.RequestID DESC LIMIT ?',
      [...args, limit],
    )
  ).map(cleanBooking);
}
export type SlotState = 'free' | 'held' | 'booked' | 'busy';
// Phân biệt: lịch đã xác nhận (booked), yêu cầu đang chờ giữ chỗ (held), gia sư tự đánh dấu bận (busy).
export async function stateGrid(tutorId: number, date: string, cx?: PoolConnection) {
  const a = await rows<Slot>(
    'SELECT DayOfWeek day,Slot slot FROM tutor_availability WHERE TutorID=?',
    [tutorId],
    cx,
  );
  const all = weeklySlots(date, a);
  const taken = await rows(
    `SELECT LEFT(LessonTime,5) time,Status status FROM tutor_requests WHERE TutorID=? AND LessonDate=? AND ${blocksSlotSql()}`,
    [tutorId, date],
    cx,
  );
  const owner = await one('SELECT UserID id FROM tutors WHERE TutorID=?', [tutorId], cx);
  const notes = owner ? await busyNotes(owner.id, date, cx) : [];
  return all.map((time) => ({
    time,
    state: (taken.some((b) => b.time === time && b.status === 'accepted')
      ? 'booked'
      : taken.some((b) => b.time === time)
        ? 'held'
        : overlapsBusy(notes, time)
          ? 'busy'
          : 'free') as SlotState,
  }));
}
async function openGrid(tutorId: number, date: string, cx?: PoolConnection) {
  return (await stateGrid(tutorId, date, cx)).filter((s) => s.state === 'free').map((s) => s.time);
}
const vnDate = (d: string) => d.split('-').reverse().join('/');
// Khi trùng giờ: nói rõ lý do và gợi ý giờ/ngày khác thay vì chỉ báo lỗi.
async function conflictMessage(tutorId: number, date: string, time: string, cx?: PoolConnection) {
  const day = await stateGrid(tutorId, date, cx),
    mine = day.find((s) => s.time === time);
  const why = !mine
    ? 'không nằm trong lịch nhận dạy của gia sư'
    : mine.state === 'held'
      ? 'vừa có yêu cầu khác giữ chỗ và đang chờ gia sư xác nhận'
      : mine.state === 'booked'
        ? 'đã có lịch học được xác nhận'
        : 'gia sư đã đánh dấu bận';
  const same = day.filter((s) => s.state === 'free').map((s) => s.time);
  let text = 'Giờ ' + time + ' ngày ' + vnDate(date) + ' ' + why + '.';
  if (same.length) text += ' Còn trống cùng ngày: ' + same.join(', ') + '.';
  else {
    for (let i = 1; i <= 14; i++) {
      const d = new Date(vnInstant(date, '12:00') + i * 86400000).toLocaleDateString('sv-SE', {
        timeZone: 'Asia/Ho_Chi_Minh',
      });
      if (!withinWindow(d)) break;
      const free = (await stateGrid(tutorId, d, cx))
        .filter((s) => s.state === 'free')
        .map((s) => s.time);
      if (free.length) {
        text +=
          ' Ngày gần nhất còn trống: ' + vnDate(d) + ' (' + free.slice(0, 4).join(', ') + ').';
        break;
      }
    }
  }
  return text + ' Hãy chọn giờ khác.';
}
function withinWindow(date: string) {
  const start = vnInstant(date, '23:59');
  return Number.isFinite(start) && start > Date.now() && start < Date.now() + 91 * 24 * 3600000;
}
export async function freeSlots(tutorId: number, raw: unknown) {
  const date = dateInput.parse(raw);
  if (
    !(await one(
      "SELECT 1 FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",
      [tutorId],
    ))
  )
    throw new HttpError(404, 'Không tìm thấy gia sư.');
  if (!withinWindow(date)) return { slots: [] };
  const states = await stateGrid(tutorId, date);
  return { slots: states.filter((x) => x.state === 'free').map((x) => x.time), states };
}
export async function notify(
  cx: PoolConnection | undefined,
  userId: number,
  requestId: number | null,
  text: string,
  kind = 'booking',
  ref: number | null = null,
) {
  await write(
    'INSERT INTO notifications (UserID,RequestID,Body,Kind,Ref) VALUES (?,?,?,?,?)',
    [userId, requestId, text, kind, ref],
    cx,
  );
}
export async function createBooking(u: User, raw: unknown) {
  return tx((cx) => createBookingInTx(u, raw, cx));
}
export async function createBookingInTx(
  u: User,
  raw: unknown,
  cx: PoolConnection,
  sendNotice = true,
  planPrice?: number,
) {
  const p = bookingInput.parse(raw);
  if (!withinWindow(p.date)) throw new HttpError(400, 'Chọn một ngày hợp lệ trong 90 ngày tới.');
  // Same tutor lock serializes requests for the same date/time; lock student too to avoid double booking.
  const tutor = await one(
    'SELECT t.TutorID,t.UserID,t.TeachingMode,t.Status,t.HourlyRate FROM tutors t WHERE t.TutorID=? FOR UPDATE',
    [p.tutorId],
    cx,
  );
  if (!tutor || tutor.Status !== 'approved')
    throw new HttpError(404, 'Không tìm thấy gia sư đang hoạt động.');
  await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [u.id], cx);
  if (!(await one('SELECT 1 FROM users WHERE UserID=? AND IsActive=1', [tutor.UserID], cx)))
    throw new HttpError(404, 'Không tìm thấy gia sư đang hoạt động.');
  if (tutor.TeachingMode !== 'both' && tutor.TeachingMode !== p.mode)
    throw new HttpError(400, 'Gia sư không dạy theo hình thức này.');
  const taught = await one(
    'SELECT HourlyRate price FROM tutor_subjects WHERE TutorID=? AND SubjectID=?',
    [p.tutorId, p.subjectId],
    cx,
  );
  if (!taught) throw new HttpError(400, 'Gia sư không dạy môn đã chọn.');
  const quoted = planPrice ?? Number(taught.price ?? tutor.HourlyRate);
  if (planPrice === undefined && (!Number.isSafeInteger(quoted) || quoted <= 0))
    throw new HttpError(409, 'Gia sư chưa cập nhật học phí cho môn này.');
  if (p.expectedPrice !== undefined && quoted !== p.expectedPrice)
    throw new HttpError(409, 'Mức phí môn học vừa thay đổi. Hãy tải lại hồ sơ trước khi đặt lịch.');
  if (
    p.gradeId &&
    !(await one(
      'SELECT 1 FROM tutor_grades WHERE TutorID=? AND GradeID=?',
      [p.tutorId, p.gradeId],
      cx,
    ))
  )
    throw new HttpError(400, 'Gia sư không dạy cấp lớp đã chọn.');
  if (!(await openGrid(p.tutorId, p.date, cx)).includes(p.time))
    throw new HttpError(409, await conflictMessage(p.tutorId, p.date, p.time, cx));
  if (overlapsBusy(await busyNotes(u.id, p.date, cx), p.time))
    throw new HttpError(
      409,
      'Bạn đã đánh dấu "Bận" trong lịch cá nhân vào khung giờ này. Bỏ đánh dấu hoặc chọn giờ khác.',
    );
  if (
    await one(
      `SELECT 1 FROM tutor_requests WHERE StudentUserID=? AND LessonDate=? AND LessonTime=? AND ${blocksSlotSql()}`,
      [u.id, p.date, p.time + ':00'],
      cx,
    )
  )
    throw new HttpError(409, 'Bạn đã có yêu cầu khác trong khung giờ này.');
  const created = await write(
    `INSERT INTO tutor_requests (StudentUserID,TutorID,SubjectID,GradeID,Mode,SessionsPerWeek,Message,LessonDate,LessonTime,QuotedRate,HoldUntilUtc)
    SELECT ?,?,?,?,?,1,?,?,?,?,${newHoldDeadlineSql} FROM DUAL WHERE TIMESTAMP(?,?)-INTERVAL 7 HOUR>UTC_TIMESTAMP(3)`,
    [
      u.id,
      p.tutorId,
      p.subjectId,
      p.gradeId ?? null,
      p.mode,
      p.message || null,
      p.date,
      p.time + ':00',
      quoted,
      holdMinutes,
      p.date,
      p.time + ':00',
      p.date,
      p.time + ':00',
    ],
    cx,
  );
  if (!created.affectedRows) throw new HttpError(409, 'Khung giờ đã qua. Hãy chọn giờ khác.');
  const id = created.insertId;
  if (sendNotice) await notify(cx, tutor.UserID, id, 'Bạn có một yêu cầu đặt lịch mới.');
  return cleanBooking((await booking(id, cx))!);
}
const actions = z.enum(['accept', 'reject', 'cancel', 'complete']);
export async function updateBooking(u: User, id: number, raw: unknown) {
  const { action } = z.object({ action: actions }).parse(raw);
  const guess = await one(
    'SELECT r.TutorID tutorId,r.StudentUserID studentId,t.UserID tutorUserId FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID WHERE r.RequestID=?',
    [id],
  );
  authorize(u, guess);
  return tx(async (cx) => {
    await one('SELECT TutorID FROM tutors WHERE TutorID=? FOR UPDATE', [guess.tutorId], cx);
    await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [guess.studentId], cx);
    const r = authorize(u, await booking(id, cx, true));
    if (r.holdExpired)
      throw new HttpError(409, 'Yêu cầu đã hết hạn giữ chỗ. Hãy đặt một lịch mới nếu vẫn cần học.');
    const request = new BookingRequest(
      r.status,
      r.date && r.time ? vnInstant(r.date, r.time) : null,
    );
    const next = request.apply(action, u.role);
    if (
      action === 'cancel' &&
      r.status === 'accepted' &&
      r.date &&
      r.time &&
      vnInstant(r.date, r.time) - Date.now() < 12 * 3600000
    )
      throw new HttpError(
        409,
        'Hủy trước giờ học dưới 12 giờ: hãy dùng mục Hủy muộn để ghi lý do.',
      );
    if (
      action === 'complete' &&
      (await one("SELECT 1 FROM lesson_disputes WHERE RequestID=? AND Status='open'", [id], cx))
    )
      throw new HttpError(409, 'Không thể hoàn thành khi sự cố đang chờ quản trị xử lý.');
    const updated = await write(
      `UPDATE tutor_requests SET Status=? WHERE RequestID=? AND NOT ${duePendingSql()}`,
      [next, id],
      cx,
    );
    if (!updated.affectedRows) throw new HttpError(409, 'Yêu cầu đã hết hạn giữ chỗ.');
    const labels = {
      accepted: 'Gia sư đã nhận dạy.',
      cancelled: 'Yêu cầu học đã được hủy.',
      completed: 'Buổi học đã hoàn thành. Bạn có thể đánh giá gia sư.',
      rejected: 'Gia sư đã từ chối yêu cầu.',
      pending: 'Yêu cầu chờ phản hồi.',
    };
    await notify(cx, u.role === 'tutor' ? r.studentId : r.tutorUserId, id, labels[next]);
    return cleanBooking((await booking(id, cx))!);
  });
}
export async function refreshRating(cx: PoolConnection, tutorId: number) {
  await write(
    'UPDATE tutors SET AvgRating=COALESCE((SELECT AVG(Rating) FROM reviews WHERE TutorID=? AND IsVisible=1),0),ReviewCount=(SELECT COUNT(*) FROM reviews WHERE TutorID=? AND IsVisible=1) WHERE TutorID=?',
    [tutorId, tutorId, tutorId],
    cx,
  );
}
export async function addReview(u: User, id: number, raw: unknown) {
  const p = z
    .object({ rating: z.number().int().min(1).max(5), comment: clean(1000).optional() })
    .parse(raw);
  await tx(async (cx) => {
    const r = authorize(u, await booking(id, cx, true));
    if (r.status !== 'completed')
      throw new HttpError(409, 'Chỉ đánh giá sau khi buổi học hoàn thành.');
    if (r.hasReview) throw new HttpError(409, 'Yêu cầu học này đã được đánh giá.');
    await write(
      'INSERT INTO reviews (RequestID,TutorID,StudentUserID,Rating,Comment) VALUES (?,?,?,?,?)',
      [id, r.tutorId, u.id, p.rating, p.comment || null],
      cx,
    );
    await refreshRating(cx, r.tutorId);
    await notify(cx, r.tutorUserId, id, 'Bạn vừa nhận được một đánh giá mới.', 'review');
  });
  return { ok: true };
}
const messageBase =
  'SELECT m.MessageID id,m.SenderID senderId,u.FullName senderName,IF(m.RecalledAt IS NULL,m.Body,NULL) text,m.RecalledAt IS NOT NULL recalled,m.CreatedAt createdAt FROM booking_messages m JOIN users u ON u.UserID=m.SenderID';
export async function getMessages(u: User, id: number) {
  authorize(u, await booking(id));
  return (
    await rows(messageBase + ' WHERE m.RequestID=? ORDER BY m.MessageID DESC LIMIT 150', [id])
  ).reverse();
}
export async function postMessage(u: User, id: number, raw: unknown) {
  const p = z.object({ text: clean(2000).refine((s) => s.length > 0) }).parse(raw);
  return tx(async (cx) => {
    const r = authorize(u, await booking(id, cx, true));
    if (!['pending', 'accepted', 'completed'].includes(r.status))
      throw new HttpError(409, 'Cuộc trò chuyện đã đóng.');
    const { insertId } = await write(
      'INSERT INTO booking_messages (RequestID,SenderID,Body) VALUES (?,?,?)',
      [id, u.id, p.text],
      cx,
    );
    await notify(
      cx,
      u.role === 'tutor' ? r.studentId : r.tutorUserId,
      id,
      'Bạn có tin nhắn mới trong yêu cầu học.',
      'message',
    );
    return one(messageBase + ' WHERE m.MessageID=?', [insertId], cx);
  });
}
export async function notices(u: User) {
  const result = await rows(
    'SELECT NotificationID id,Body text,RequestID bookingId,Kind kind,Ref ref,IsRead `read`,CreatedAt createdAt FROM notifications WHERE UserID=? ORDER BY NotificationID DESC LIMIT 80',
    [u.id],
  );
  return result.map((r) => ({ ...r, read: !!r.read }));
}
