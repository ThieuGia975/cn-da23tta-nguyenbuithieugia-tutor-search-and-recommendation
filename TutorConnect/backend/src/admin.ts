import { z } from 'zod';
import { one, rows, tx, write } from './db.js';
import { clean } from './catalog.js';
import { getBookings, refreshRating } from './bookings.js';
import { displayedStatusSql } from './booking-holds.js';
import { HttpError, type User } from './domain.js';
import { adminDecideTutor, adminTutorList } from './vetting.js';
import { setReviewVisibility } from './reviews.js';
import { disconnectAccount } from './account-moderation.js';
import { audit } from './audit.js';
export async function dashboard(u: User) {
  const users = u.role === 'admin';
  const args = users ? [] : [u.id];
  const filter = users
    ? ''
    : u.role === 'student'
      ? ' WHERE r.StudentUserID=?'
      : ' WHERE t.UserID=?';
  const from = ' FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID' + filter;
  const counts: Record<string, number> = {
    pending: 0,
    accepted: 0,
    completed: 0,
    cancelled: 0,
    rejected: 0,
    favorites: 0,
    students: 0,
    tutors: 0,
    users: 0,
    reviews: 0,
    approved: 0,
  };
  for (const r of await rows(
    'SELECT ' + displayedStatusSql() + ' status,COUNT(*) c' + from + ' GROUP BY 1',
    args,
  ))
    counts[r.status] = Number(r.c);
  let pendingTutors = 0;
  if (users) {
    const [a, b, c] = await Promise.all([
      rows('SELECT Role role,COUNT(*) c FROM users GROUP BY Role'),
      rows('SELECT Status status,COUNT(*) c FROM tutors GROUP BY Status'),
      one('SELECT COUNT(*) c FROM reviews WHERE IsVisible=1'),
    ]);
    counts.students = Number(a.find((r) => r.role === 'student')?.c || 0);
    counts.tutors = Number(a.find((r) => r.role === 'tutor')?.c || 0);
    counts.users = a.reduce((x, r) => x + Number(r.c), 0);
    counts.approved = Number(b.find((r) => r.status === 'approved')?.c || 0);
    pendingTutors = Number(b.find((r) => r.status === 'pending')?.c || 0);
    counts.reviews = Number(c?.c || 0);
  } else if (u.role === 'student')
    counts.favorites = Number(
      (await one('SELECT COUNT(*) c FROM favorites WHERE UserID=?', [u.id]))?.c || 0,
    );
  else
    counts.reviews = Number(
      (await one('SELECT ReviewCount c FROM tutors WHERE UserID=?', [u.id]))?.c || 0,
    );
  // CreatedAt is a TIMESTAMP. Group its epoch in GMT+7 independently of the database session time zone.
  const vnOffsetSeconds = 7 * 60 * 60;
  const vnNow = new Date(Date.now() + vnOffsetSeconds * 1000),
    year = vnNow.getUTCFullYear(),
    month = vnNow.getUTCMonth();
  const boundary = (delta: number) => Date.UTC(year, month + delta, 1) / 1000 - vnOffsetSeconds;
  const monthData = await rows(
    "SELECT DATE_FORMAT(TIMESTAMPADD(SECOND,UNIX_TIMESTAMP(r.CreatedAt)+25200,'1970-01-01 00:00:00'), '%Y-%m') ym,COUNT(*) c" +
      from +
      (filter ? ' AND ' : ' WHERE ') +
      'r.CreatedAt>=FROM_UNIXTIME(?) AND r.CreatedAt<FROM_UNIXTIME(?) GROUP BY ym',
    [...args, boundary(-5), boundary(1)],
  );
  const monthStats = Array.from({ length: 6 }, (_, n) => {
    const d = new Date(Date.UTC(year, month - 5 + n, 1));
    const key = d.toISOString().slice(0, 7);
    const [y, m] = key.split('-');
    return { label: m + '/' + y, count: Number(monthData.find((row) => row.ym === key)?.c || 0) };
  });
  return {
    counts,
    bookingTotal:
      counts.pending + counts.accepted + counts.completed + counts.cancelled + counts.rejected,
    bookings: await getBookings(u, 8),
    monthStats,
    pendingTutors,
  };
}
export async function adminList(section: string) {
  if (section === 'users')
    return (
      await rows(
        'SELECT u.UserID id,u.FullName name,u.Email email,u.Role role,u.IsActive active,s.ReportID moderationReportId FROM users u LEFT JOIN trust_account_locks s ON u.UserID=s.UserID ORDER BY u.UserID DESC LIMIT 300',
      )
    ).map((x) => ({ ...x, active: !!x.active }));
  if (section === 'tutors') return adminTutorList();
  if (section === 'reviews')
    return (
      await rows(
        "SELECT r.ReviewID id,s.FullName name,u.FullName tutorName,r.Rating rating,r.Comment comment,r.IsVisible visible,r.HiddenReason hiddenReason,(SELECT COUNT(*) FROM review_reports p WHERE p.ReviewID=r.ReviewID AND p.Status='open') openReports,r.CreatedAt createdAt FROM reviews r JOIN users s ON s.UserID=r.StudentUserID JOIN tutors t ON t.TutorID=r.TutorID JOIN users u ON u.UserID=t.UserID ORDER BY r.ReviewID DESC LIMIT 300",
      )
    ).map((x) => ({ ...x, visible: !!x.visible }));
  if (section === 'subjects')
    return rows('SELECT SubjectID id,SubjectName name FROM subjects ORDER BY SubjectID');
  if (section === 'grades')
    return rows('SELECT GradeID id,GradeName name FROM grade_levels ORDER BY SortOrder,GradeID');
  throw new HttpError(404, 'Không tìm thấy danh mục.');
}
export async function adminUpdate(u: User, section: string, id: number, raw: unknown) {
  if (section === 'users') {
    const p = z.object({ active: z.boolean() }).parse(raw);
    if (id === u.id) throw new HttpError(400, 'Không thể khóa chính tài khoản này.');
    await tx(async (cx) => {
      const target = await one(
        'SELECT Role role,IsActive active FROM users WHERE UserID=? FOR UPDATE',
        [id],
        cx,
      );
      if (!target) throw new HttpError(404, 'Không tìm thấy tài khoản.');
      if (target.role === 'admin')
        throw new HttpError(403, 'Không thay đổi trạng thái của quản trị viên.');
      if (await one('SELECT 1 FROM trust_account_locks WHERE UserID=?', [id], cx))
        throw new HttpError(
          409,
          'Tài khoản đang bị xử lý theo báo cáo. Chỉ mở khi hết hạn hoặc chấp nhận khiếu nại ở mục Báo cáo vi phạm.',
        );
      if (!!target.active === p.active) return;
      await write(
        'UPDATE users SET IsActive=?,SessionVersion=SessionVersion+1 WHERE UserID=?',
        [+p.active, id],
        cx,
      );
      await audit(cx, u.id, p.active ? 'user.unlocked' : 'user.locked', 'user', id);
    });
    if (!p.active) disconnectAccount(id);
  } else if (section === 'tutors') return adminDecideTutor(u, id, raw);
  else if (section === 'reviews') return setReviewVisibility(u, id, raw);
  else if (section === 'subjects' || section === 'grades')
    return catalogChange(section, 'update', id, raw);
  else throw new HttpError(404, 'Không tìm thấy danh mục.');
  return { ok: true };
}
export async function catalogChange(
  section: string,
  action: 'insert' | 'update' | 'delete',
  id?: number,
  raw?: unknown,
) {
  if (section !== 'subjects' && section !== 'grades')
    throw new HttpError(404, 'Không tìm thấy danh mục.');
  const [table, key, column] =
    section === 'subjects'
      ? ['subjects', 'SubjectID', 'SubjectName']
      : ['grade_levels', 'GradeID', 'GradeName'];
  if (action === 'delete') {
    const r = await write('DELETE FROM ' + table + ' WHERE ' + key + '=?', [id]);
    if (!r.affectedRows) throw new HttpError(404, 'Không tìm thấy mục này.');
  } else {
    const { name } = z.object({ name: clean(100).refine((s) => s.length > 0) }).parse(raw);
    const args: (number | string)[] = [name];
    if (id) args.push(id);
    if (
      await one(
        'SELECT 1 FROM ' + table + ' WHERE ' + column + '=?' + (id ? ' AND ' + key + '<>?' : ''),
        args,
      )
    )
      throw new HttpError(409, 'Tên này đã tồn tại.');
    if (action === 'update') {
      const r = await write('UPDATE ' + table + ' SET ' + column + '=? WHERE ' + key + '=?', [
        name,
        id,
      ]);
      if (!r.affectedRows) throw new HttpError(404, 'Không tìm thấy mục này.');
    } else if (section === 'subjects')
      await write('INSERT INTO subjects (SubjectName) VALUES (?)', [name]);
    else
      await write(
        "INSERT INTO grade_levels (GradeName,GradeGroup,SortOrder) VALUES (?,'Khác',100)",
        [name],
      );
  }
  return { ok: true };
}
