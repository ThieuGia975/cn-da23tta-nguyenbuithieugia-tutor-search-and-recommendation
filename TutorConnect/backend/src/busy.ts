import type { PoolConnection } from 'mysql2/promise';
import { rows } from './db.js';
// Ghi chú cá nhân chỉ chặn lịch khi chủ tài khoản chủ động đánh dấu "Bận" (IsBusy=1).
export type BusyNote = { s: string | null; e: string | null };
export async function busyNotes(userId: number, date: string, cx?: PoolConnection) {
  return rows<BusyNote>(
    'SELECT LEFT(StartTime,5) s,LEFT(EndTime,5) e FROM personal_calendar_notes WHERE UserID=? AND NoteDate=? AND IsBusy=1',
    [userId, date],
    cx,
  );
}
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
// Buổi học kéo dài 60 phút. Ghi chú không có giờ = bận cả ngày; thiếu giờ kết thúc = 60 phút.
export function overlapsBusy(notes: BusyNote[], time: string) {
  const a = mins(time),
    b = a + 60;
  return notes.some((n) => !n.s || (mins(n.s) < b && (n.e ? mins(n.e) : mins(n.s) + 60) > a));
}
