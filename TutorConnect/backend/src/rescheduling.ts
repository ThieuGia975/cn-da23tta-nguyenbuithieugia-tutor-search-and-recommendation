import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { db, one, rows, tx, write } from './db.js';
import { dayFor, HttpError, vnInstant, weeklySlots, type Slot, type User } from './domain.js';
import { clean, idSchema } from './catalog.js';
import { blocksSlotSql } from './booking-holds.js';
import { busyNotes, overlapsBusy } from './busy.js';

type Status = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
type Schedule = { date: string; time: string };
type RequestRow = {
  id: number;
  tutorId: number;
  tutorUserId: number;
  studentId: number;
  date: string | null;
  time: string | null;
  status: string;
};
type Offer = {
  id: number;
  bookingId: number;
  proposedBy: number;
  oldDate: string;
  oldTime: string;
  newDate: string;
  newTime: string;
  note: string;
  status: Status;
  createdAt: string;
};

const migration = `CREATE TABLE IF NOT EXISTS booking_reschedules (
  RescheduleID INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  RequestID INT NOT NULL, ProposedBy INT NOT NULL,
  OldDate DATE NOT NULL, OldTime TIME NOT NULL, NewDate DATE NOT NULL, NewTime TIME NOT NULL,
  Note VARCHAR(500) NOT NULL DEFAULT '',
  Status ENUM('pending','accepted','declined','withdrawn','expired') NOT NULL DEFAULT 'pending',
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ResolvedAt TIMESTAMP NULL DEFAULT NULL,
  OpenRequestID INT NULL,
  CONSTRAINT chk_reschedule_open CHECK ((Status='pending' AND OpenRequestID IS NOT NULL) OR (Status<>'pending' AND OpenRequestID IS NULL)),
  UNIQUE KEY uq_reschedule_pending (OpenRequestID),
  INDEX idx_reschedule_history (RequestID, RescheduleID),
  CONSTRAINT fk_reschedule_request FOREIGN KEY (RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,
  CONSTRAINT fk_reschedule_proposer FOREIGN KEY (ProposedBy) REFERENCES users(UserID) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`;
export async function ensureReschedules() {
  try {
    await db.query('SELECT RescheduleID FROM booking_reschedules LIMIT 0');
  } catch (error: any) {
    if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
    await db.query(migration);
  }
}
const dateSchema = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/);
const create = z.object({ date: dateSchema, time: timeSchema, note: clean(500).optional() });
const resolution = z.object({
  proposalId: idSchema,
  action: z.enum(['accept', 'decline', 'withdraw']),
});
const select =
  'SELECT RescheduleID id,RequestID bookingId,ProposedBy proposedBy,OldDate oldDate,LEFT(OldTime,5) oldTime,NewDate newDate,LEFT(NewTime,5) newTime,Note note,Status status,CreatedAt createdAt FROM booking_reschedules';
async function attached(id: number, cx?: PoolConnection) {
  return one<RequestRow>(
    'SELECT r.RequestID id,r.TutorID tutorId,t.UserID tutorUserId,r.StudentUserID studentId,r.Status status,r.LessonDate date,LEFT(r.LessonTime,5) time FROM tutor_requests r JOIN tutors t ON r.TutorID=t.TutorID WHERE r.RequestID=?',
    [id],
    cx,
  );
}
function peer(u: User, r: RequestRow | undefined) {
  if (
    !r ||
    !(
      (u.role === 'student' && r.studentId === u.id) ||
      (u.role === 'tutor' && r.tutorUserId === u.id)
    )
  )
    throw new HttpError(404, 'Không tìm thấy yêu cầu học.');
  return u.role === 'student' ? r.tutorUserId : r.studentId;
}
function current(r: RequestRow) {
  if (r.status !== 'accepted' || !r.date || !r.time || vnInstant(r.date, r.time) <= Date.now())
    throw new HttpError(409, 'Chỉ đổi lịch đã xác nhận, có ngày giờ và chưa bắt đầu.');
  return { date: r.date, time: r.time };
}
function isExpired(p: Offer, r: RequestRow) {
  return (
    p.status === 'pending' &&
    (r.status !== 'accepted' ||
      r.date !== p.oldDate ||
      r.time !== p.oldTime ||
      Math.min(vnInstant(p.oldDate, p.oldTime), vnInstant(p.newDate, p.newTime)) <= Date.now())
  );
}
// Lock tutor then student, same order as new booking creation. Check the schedule again after acquiring locks.
async function locked(id: number, u: User, cx: PoolConnection, guess: RequestRow) {
  await one('SELECT TutorID FROM tutors WHERE TutorID=? FOR UPDATE', [guess.tutorId], cx);
  await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [guess.studentId], cx);
  const row = await one<RequestRow>(
    'SELECT r.RequestID id,r.TutorID tutorId,? tutorUserId,r.StudentUserID studentId,r.Status status,r.LessonDate date,LEFT(r.LessonTime,5) time FROM tutor_requests r WHERE r.RequestID=? FOR UPDATE',
    [guess.tutorUserId, id],
    cx,
  );
  const other = peer(u, row);
  return { row: row!, other };
}
async function verifySlot(r: RequestRow, s: Schedule, cx: PoolConnection) {
  dayFor(s.date);
  const when = vnInstant(s.date, s.time),
    now = Date.now();
  if (!Number.isFinite(when) || when <= now || when > now + 90 * 86400000)
    throw new HttpError(400, 'Chọn khung giờ trong 90 ngày tới.');
  if (s.date === r.date && s.time === r.time)
    throw new HttpError(400, 'Giờ mới phải khác lịch hiện tại.');
  const availability = await rows<Slot>(
    'SELECT DayOfWeek day,Slot slot FROM tutor_availability WHERE TutorID=?',
    [r.tutorId],
    cx,
  );
  if (!weeklySlots(s.date, availability).includes(s.time))
    throw new HttpError(409, 'Giờ này không còn thuộc lịch rảnh của gia sư.');
  const busy = await one(
    `SELECT 1 FROM tutor_requests WHERE RequestID<>? AND LessonDate=? AND LessonTime=? AND ${blocksSlotSql()} AND (TutorID=? OR StudentUserID=?) LIMIT 1`,
    [r.id, s.date, s.time + ':00', r.tutorId, r.studentId],
    cx,
  );
  if (busy) throw new HttpError(409, 'Giờ này trùng một yêu cầu học khác. Lịch cũ vẫn giữ nguyên.');
  const tutorNotes = await busyNotes(r.tutorUserId, s.date, cx),
    studentNotes = await busyNotes(r.studentId, s.date, cx);
  if (overlapsBusy(tutorNotes, s.time) || overlapsBusy(studentNotes, s.time))
    throw new HttpError(409, 'Một bên đã đánh dấu "Bận" vào giờ này. Lịch cũ vẫn giữ nguyên.');
}
const alert = (id: number, other: number, text: string, cx: PoolConnection) =>
  write(
    "INSERT INTO notifications(UserID,RequestID,Body,Kind) VALUES (?,?,?,'reschedule')",
    [other, id, text],
    cx,
  );
export async function rescheduleHistory(u: User, id: number) {
  const r = await attached(id);
  peer(u, r);
  const all = await rows<Offer>(select + ' WHERE RequestID=? ORDER BY RescheduleID DESC LIMIT 15', [
    id,
  ]);
  return { items: all.map((p) => (isExpired(p, r!) ? { ...p, status: 'expired' } : p)) };
}
export async function propose(u: User, id: number, raw: unknown) {
  const p = create.parse(raw);
  const guess = await attached(id);
  peer(u, guess);
  return tx(async (cx) => {
    const { row, other } = await locked(id, u, cx, guess!),
      old = current(row);
    const pending = await one<Offer>(
      select + " WHERE RequestID=? AND Status='pending' FOR UPDATE",
      [id],
      cx,
    );
    if (pending) {
      if (!isExpired(pending, row))
        throw new HttpError(409, 'Buổi này đã có một đề xuất đang chờ.');
      await write(
        "UPDATE booking_reschedules SET Status='expired',OpenRequestID=NULL,ResolvedAt=CURRENT_TIMESTAMP WHERE RescheduleID=?",
        [pending.id],
        cx,
      );
    }
    await verifySlot(row, p, cx);
    const { insertId } = await write(
      'INSERT INTO booking_reschedules(RequestID,ProposedBy,OldDate,OldTime,NewDate,NewTime,Note,OpenRequestID) VALUES (?,?,?,?,?,?,?,?)',
      [id, u.id, old.date, old.time + ':00', p.date, p.time + ':00', p.note || '', id],
      cx,
    );
    await alert(id, other, 'Bạn có một đề xuất đổi lịch. Xem Yêu cầu học để phản hồi.', cx);
    return { id: insertId };
  });
}
export async function resolveProposal(u: User, id: number, raw: unknown) {
  const p = resolution.parse(raw);
  const guess = await attached(id);
  peer(u, guess);
  return tx(async (cx) => {
    const { row, other } = await locked(id, u, cx, guess!);
    const offer = await one<Offer>(
      select + ' WHERE RequestID=? AND RescheduleID=? FOR UPDATE',
      [id, p.proposalId],
      cx,
    );
    if (!offer) throw new HttpError(404, 'Không tìm thấy đề xuất.');
    if (p.action === 'withdraw' ? u.id !== offer.proposedBy : u.id === offer.proposedBy)
      throw new HttpError(
        403,
        'Chỉ người nhận được xác nhận hoặc từ chối; người gửi có thể rút đề xuất.',
      );
    if (offer.status !== 'pending' || isExpired(offer, row))
      throw new HttpError(409, 'Đề xuất đã hết hiệu lực hoặc đã được xử lý.');
    if (p.action === 'accept') {
      current(row);
      await verifySlot(row, { date: offer.newDate, time: offer.newTime }, cx);
      await write(
        'UPDATE tutor_requests SET LessonDate=?,LessonTime=? WHERE RequestID=?',
        [offer.newDate, offer.newTime + ':00', id],
        cx,
      );
    }
    const result =
      p.action === 'accept' ? 'accepted' : p.action === 'decline' ? 'declined' : 'withdrawn';
    await write(
      'UPDATE booking_reschedules SET Status=?,OpenRequestID=NULL,ResolvedAt=CURRENT_TIMESTAMP WHERE RescheduleID=?',
      [result, offer.id],
      cx,
    );
    const messages = {
      accepted: 'Đề xuất đổi lịch đã được xác nhận. Lịch học đã cập nhật.',
      declined: 'Đề xuất đổi lịch đã bị từ chối. Lịch học cũ giữ nguyên.',
      withdrawn: 'Đề xuất đổi lịch đã được rút. Lịch học cũ giữ nguyên.',
    };
    await alert(id, other, messages[result], cx);
    return { status: result };
  });
}
