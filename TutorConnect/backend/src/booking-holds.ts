import { db, one, rows, tx, write } from './db.js';

const conf = Number(process.env.BOOKING_HOLD_MINUTES || 720);
export const holdMinutes = Number.isInteger(conf) && conf >= 1 && conf <= 1440 ? conf : 720;
const clock = 'UTC_TIMESTAMP(3)';
const col = (alias: string, k: string) => (alias ? alias + '.' + k : k);
// These alias parameters are internal SQL constants. Never pass user input.
export function duePendingSql(alias = '') {
  const status = col(alias, 'Status'),
    due = col(alias, 'HoldUntilUtc');
  return `(${status}='pending' AND ${due} IS NOT NULL AND ${due}<=${clock})`;
}
export function blocksSlotSql(alias = '') {
  const status = col(alias, 'Status'),
    due = col(alias, 'HoldUntilUtc');
  return `(${status}='accepted' OR (${status}='pending' AND (${due} IS NULL OR ${due}>${clock})))`;
}
export function expiredHoldSql(alias = 'r') {
  return `(${col(alias, 'HoldExpiredUtc')} IS NOT NULL OR ${duePendingSql(alias)})`;
}
export function displayedStatusSql(alias = 'r') {
  return `CASE WHEN ${duePendingSql(alias)} THEN 'cancelled' ELSE ${col(alias, 'Status')} END`;
}
export const newHoldDeadlineSql = `LEAST(DATE_ADD(${clock},INTERVAL ? MINUTE),TIMESTAMP(?,?)-INTERVAL 7 HOUR)`;
export function isoUtc(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.toISOString() : null;
  const raw = String(v).replace(' ', 'T');
  const value = new Date(raw + (raw.endsWith('Z') ? '' : 'Z'));
  return Number.isFinite(value.getTime()) ? value.toISOString() : null;
}
export async function ensureBookingHolds() {
  const flags = [
    ['HoldUntilUtc', 'DATETIME(3) NULL'],
    ['HoldExpiredUtc', 'DATETIME(3) NULL'],
  ] as const;
  for (const [name, definition] of flags) {
    if (
      !(await one(
        "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tutor_requests' AND COLUMN_NAME=?",
        [name],
      ))
    ) {
      try {
        await db.query('ALTER TABLE tutor_requests ADD COLUMN ' + name + ' ' + definition);
      } catch (e: any) {
        if (e.code !== 'ER_DUP_FIELDNAME') throw e;
      }
    }
  }
  if (
    !(await one(
      "SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tutor_requests' AND INDEX_NAME='idx_booking_hold_scan'",
    ))
  ) {
    try {
      await db.query(
        'CREATE INDEX idx_booking_hold_scan ON tutor_requests(Status,HoldUntilUtc,RequestID)',
      );
    } catch (e: any) {
      if (e.code !== 'ER_DUP_KEYNAME') throw e;
    }
  }
  // CreatedAt is TIMESTAMP. UNIX_TIMESTAMP(column) yields its absolute epoch independent of session TZ.
  const fromCreate = "TIMESTAMPADD(SECOND,UNIX_TIMESTAMP(CreatedAt),'1970-01-01 00:00:00')";
  const fromCreatedDeadline = `DATE_ADD(${fromCreate},INTERVAL ? MINUTE)`;
  await write(
    `UPDATE tutor_requests SET HoldUntilUtc=LEAST(${fromCreatedDeadline},COALESCE(TIMESTAMP(LessonDate,LessonTime)-INTERVAL 7 HOUR,${fromCreatedDeadline})) WHERE Status='pending' AND HoldUntilUtc IS NULL`,
    [holdMinutes, holdMinutes],
  );
}
type Due = {
  id: number;
  tutorId: number;
  studentId: number;
  tutorUserId: number;
  seriesId: number | null;
};
export async function expireBookingHolds() {
  const candidates =
    await rows<Due>(`SELECT r.RequestID id,r.TutorID tutorId,r.StudentUserID studentId,t.UserID tutorUserId,p.SeriesID seriesId
  FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID LEFT JOIN lesson_plan_items p ON p.RequestID=r.RequestID
  WHERE ${duePendingSql('r')} ORDER BY r.HoldUntilUtc,r.RequestID LIMIT 120`);
  const groups = new Map<string, Due[]>();
  for (const b of candidates) {
    const key = b.seriesId ? 'series:' + b.seriesId : 'booking:' + b.id;
    const group = groups.get(key) || [];
    group.push(b);
    groups.set(key, group);
  }
  let changed = 0;
  for (const group of groups.values()) {
    changed += await tx(async (cx) => {
      group.sort((a, b) => a.id - b.id);
      const first = group[0];
      // Same ordering as booking creation and acceptance. Re-read conditions under the locks.
      await one('SELECT TutorID FROM tutors WHERE TutorID=? FOR UPDATE', [first.tutorId], cx);
      await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [first.studentId], cx);
      const done: Due[] = [];
      for (const row of group) {
        const result = await write(
          `UPDATE tutor_requests SET Status='cancelled',HoldExpiredUtc=${clock} WHERE RequestID=? AND ${duePendingSql()}`,
          [row.id],
          cx,
        );
        if (result.affectedRows) done.push(row);
      }
      if (!done.length) return 0;
      const text = first.seriesId
        ? `Gói học #${first.seriesId}: ${done.length} buổi chờ phản hồi đã hết hạn giữ chỗ.`
        : 'Yêu cầu học đã hết hạn vì chưa được xác nhận. Khung giờ đã được mở lại.';
      const id = done[0].id,
        ref = first.seriesId ?? null;
      await write(
        "INSERT INTO notifications (UserID,RequestID,Body,Kind,Ref) VALUES (?,?,?,'hold_expired',?),(?,?,?,'hold_expired',?)",
        [first.studentId, id, text, ref, first.tutorUserId, id, text, ref],
        cx,
      );
      return done.length;
    });
  }
  return changed;
}
export function startBookingHoldWorker() {
  let busy = false;
  const interval = Number(process.env.BOOKING_HOLD_POLL_MS || 15000);
  const delay =
    Number.isInteger(interval) && interval >= 1000 && interval <= 120000 ? interval : 15000;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await expireBookingHolds();
    } catch (e: any) {
      console.error(JSON.stringify({ event: 'booking.hold.scan.failed', code: e.code || 'error' }));
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void run(), delay);
  timer.unref();
  void run();
}
