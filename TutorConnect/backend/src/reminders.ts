import { one, rows, tx, write } from './db.js';
import { vnInstant } from './domain.js';
import { notify } from './bookings.js';

const VN = 7 * 3600000;
const format = (ms: number) => new Date(ms + VN).toISOString().slice(0, 19).replace('T', ' ');
type Lesson = {
  id: number;
  studentId: number;
  tutorUserId: number;
  date: string;
  time: string;
  status: string;
  subjectName: string;
  studentActive: number;
  tutorActive: number;
};
export function dueReminder(date: string, time: string, now: number): 1440 | 60 | null {
  const left = vnInstant(date, time.slice(0, 5)) - now;
  if (left <= 0 || !Number.isFinite(left)) return null;
  if (left <= 3600000) return 60;
  if (left <= 86400000) return 1440;
  return null;
}
export async function ensureReminders() {
  try {
    await rows('SELECT ReminderID FROM lesson_reminder_log LIMIT 0');
    return;
  } catch (e) {
    if ((e as { code?: string }).code !== 'ER_NO_SUCH_TABLE') throw e;
  }
  await write(`CREATE TABLE IF NOT EXISTS lesson_reminder_log (
 ReminderID BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 RequestID INT NOT NULL, UserID INT NOT NULL,
 LessonDate DATE NOT NULL, LessonTime TIME NOT NULL, OffsetMinutes SMALLINT UNSIGNED NOT NULL,
 SentAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_lesson_reminder_schedule (RequestID,UserID,LessonDate,LessonTime,OffsetMinutes),
 CONSTRAINT fk_reminder_request FOREIGN KEY(RequestID) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,
 CONSTRAINT fk_reminder_user FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE,
 CONSTRAINT chk_reminder_offset CHECK (OffsetMinutes IN (60,1440))
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}
export async function dispatchReminders(options: { now?: number; onlyBooking?: number } = {}) {
  const now = options.now ?? Date.now(),
    start = format(now),
    midnight = format(now).slice(0, 10),
    last = format(now + 86400000);
  const params = [midnight, last.slice(0, 10), start, last];
  const candidates = await rows<{ id: number }>(
    `SELECT r.RequestID id FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID
 JOIN users tutor ON tutor.UserID=t.UserID JOIN users student ON student.UserID=r.StudentUserID
 WHERE r.Status='accepted' AND r.LessonDate BETWEEN ? AND ?
 AND TIMESTAMP(r.LessonDate,r.LessonTime)>? AND TIMESTAMP(r.LessonDate,r.LessonTime)<=?
 AND (student.IsActive=1 OR tutor.IsActive=1)
 AND ((student.IsActive=1 AND NOT EXISTS (SELECT 1 FROM lesson_reminder_log l WHERE l.RequestID=r.RequestID AND l.UserID=student.UserID AND l.LessonDate=r.LessonDate AND l.LessonTime=r.LessonTime AND l.OffsetMinutes=CASE WHEN TIMESTAMP(r.LessonDate,r.LessonTime)<=DATE_ADD(?,INTERVAL 1 HOUR) THEN 60 ELSE 1440 END))
   OR (tutor.IsActive=1 AND NOT EXISTS (SELECT 1 FROM lesson_reminder_log l WHERE l.RequestID=r.RequestID AND l.UserID=tutor.UserID AND l.LessonDate=r.LessonDate AND l.LessonTime=r.LessonTime AND l.OffsetMinutes=CASE WHEN TIMESTAMP(r.LessonDate,r.LessonTime)<=DATE_ADD(?,INTERVAL 1 HOUR) THEN 60 ELSE 1440 END)))
 ${options.onlyBooking ? 'AND r.RequestID=?' : ''}
 ORDER BY r.LessonDate,r.LessonTime,r.RequestID LIMIT 100`,
    [...params, start, start, ...(options.onlyBooking ? [options.onlyBooking] : [])],
  );
  let sent = 0;
  for (const candidate of candidates) {
    sent += await tx(async (cx) => {
      // Serialize with cancellation or approved rescheduling; re-read after locking.
      if (
        !(await one(
          'SELECT RequestID FROM tutor_requests WHERE RequestID=? FOR UPDATE',
          [candidate.id],
          cx,
        ))
      )
        return 0;
      const r = await one<Lesson>(
        `SELECT r.RequestID id,r.StudentUserID studentId,t.UserID tutorUserId,r.LessonDate date,r.LessonTime time,
    r.Status status,s.SubjectName subjectName,student.IsActive studentActive,tutor.IsActive tutorActive
    FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN subjects s ON s.SubjectID=r.SubjectID
    JOIN users student ON student.UserID=r.StudentUserID JOIN users tutor ON tutor.UserID=t.UserID WHERE r.RequestID=?`,
        [candidate.id],
        cx,
      );
      if (!r || r.status !== 'accepted' || !r.date || !r.time) return 0;
      const offset = dueReminder(r.date, r.time, options.now ?? Date.now());
      if (!offset) return 0;
      let count = 0;
      for (const [userId, active] of [
        [r.studentId, r.studentActive],
        [r.tutorUserId, r.tutorActive],
      ]) {
        if (!active) continue;
        const result = await write(
          'INSERT IGNORE INTO lesson_reminder_log(RequestID,UserID,LessonDate,LessonTime,OffsetMinutes) VALUES (?,?,?,?,?)',
          [r.id, userId, r.date, r.time, offset],
          cx,
        );
        if (!result.affectedRows) continue;
        const body =
          'Nhắc lịch: ' +
          r.subjectName +
          ' lúc ' +
          r.time.slice(0, 5) +
          ' ngày ' +
          r.date.split('-').reverse().join('/') +
          ' (giờ Việt Nam). Buổi học bắt đầu trong ' +
          (offset === 1440 ? '24 giờ' : '1 giờ') +
          ' tới.';
        await notify(cx, userId, r.id, body.slice(0, 250), 'reminder', r.id);
        count++;
      }
      return count;
    });
  }
  return { sent };
}
export function startReminderWorker() {
  if (process.env.REMINDERS_ENABLED === 'false') return () => {};
  const intervalMs = Math.max(
    10000,
    Math.min(3600000, Number(process.env.REMINDERS_POLL_MS) || 60000),
  );
  let active = false;
  const tick = async () => {
    if (active) return;
    active = true;
    try {
      await dispatchReminders();
    } catch (e) {
      console.error('Reminder scan failed:', (e as { code?: string }).code || 'error');
    } finally {
      active = false;
    }
  };
  const interval = setInterval(() => void tick(), intervalMs);
  interval.unref();
  void tick();
  return () => clearInterval(interval);
}
