import { z } from 'zod';
import { one, rows, tx, write } from './db.js';
import { HttpError, type User } from './domain.js';
import { clean } from './catalog.js';
import { notify, refreshRating } from './bookings.js';
import { audit } from './audit.js';
// Mỗi buổi học đã hoàn thành chỉ có tối đa một đánh giá (UNIQUE RequestID + kiểm tra trạng thái ở addReview).
const reportInput = z.object({
  reason: z.enum(['offensive', 'fake', 'spam', 'privacy', 'other']),
  detail: clean(500).optional(),
});
export const reasonText = {
  offensive: 'Ngôn từ xúc phạm',
  fake: 'Nghi đánh giá giả',
  spam: 'Spam / quảng cáo',
  privacy: 'Lộ thông tin cá nhân',
  other: 'Lý do khác',
} as const;
export async function reportReview(u: User, reviewId: number, raw: unknown) {
  const p = reportInput.parse(raw);
  const r = await one(
    'SELECT ReviewID id,StudentUserID author,IsVisible visible FROM reviews WHERE ReviewID=?',
    [reviewId],
  );
  if (!r || !r.visible) throw new HttpError(404, 'Không tìm thấy đánh giá.');
  if (r.author === u.id) throw new HttpError(409, 'Bạn không thể báo cáo đánh giá của chính mình.');
  if (p.reason === 'other' && !(p.detail && p.detail.length >= 5))
    throw new HttpError(400, 'Hãy mô tả ngắn lý do báo cáo.');
  const dup = await one('SELECT 1 FROM review_reports WHERE ReviewID=? AND ReporterID=?', [
    reviewId,
    u.id,
  ]);
  if (dup) throw new HttpError(409, 'Bạn đã báo cáo đánh giá này. Quản trị viên sẽ xem xét.');
  await write('INSERT INTO review_reports (ReviewID,ReporterID,Reason,Detail) VALUES (?,?,?,?)', [
    reviewId,
    u.id,
    p.reason,
    p.detail || '',
  ]);
  return { ok: true };
}
export async function adminReports(status: unknown) {
  const st = z
    .enum(['open', 'actioned', 'dismissed'])
    .optional()
    .parse(status || undefined);
  return rows(
    `SELECT p.ReportID id,p.Reason reason,p.Detail detail,p.Status status,p.AdminNote adminNote,p.CreatedAt createdAt,rp.FullName reporterName,rp.Role reporterRole,
  r.ReviewID reviewId,r.Rating rating,r.Comment comment,r.IsVisible visible,s.FullName studentName,tu.FullName tutorName
  FROM review_reports p JOIN reviews r ON r.ReviewID=p.ReviewID JOIN users rp ON rp.UserID=p.ReporterID JOIN users s ON s.UserID=r.StudentUserID
  JOIN tutors t ON t.TutorID=r.TutorID JOIN users tu ON tu.UserID=t.UserID ${st ? 'WHERE p.Status=?' : ''} ORDER BY (p.Status='open') DESC,p.ReportID DESC LIMIT 200`,
    st ? [st] : [],
  );
}
const hideInput = z.object({ visible: z.boolean(), reason: clean(300).optional() });
export async function setReviewVisibility(admin: User, id: number, raw: unknown) {
  const p = hideInput.parse(raw);
  if (!p.visible && !(p.reason && p.reason.length >= 10))
    throw new HttpError(400, 'Cần ghi lý do ẩn đánh giá (ít nhất 10 ký tự).');
  await tx(async (cx) => {
    const r = await one(
      'SELECT r.TutorID tutorId,r.RequestID requestId,r.StudentUserID studentId FROM reviews r WHERE r.ReviewID=? FOR UPDATE',
      [id],
      cx,
    );
    if (!r) throw new HttpError(404, 'Không tìm thấy đánh giá.');
    if (p.visible)
      await write(
        'UPDATE reviews SET IsVisible=1,HiddenReason=NULL,HiddenAt=NULL,HiddenBy=NULL WHERE ReviewID=?',
        [id],
        cx,
      );
    else {
      await write(
        'UPDATE reviews SET IsVisible=0,HiddenReason=?,HiddenAt=CURRENT_TIMESTAMP,HiddenBy=? WHERE ReviewID=?',
        [p.reason, admin.id, id],
        cx,
      );
      await write(
        "UPDATE review_reports SET Status='actioned',AdminNote=?,ResolvedAt=CURRENT_TIMESTAMP WHERE ReviewID=? AND Status='open'",
        [p.reason, id],
        cx,
      );
      await notify(
        cx,
        r.studentId,
        r.requestId,
        'Đánh giá của bạn đã bị ẩn khỏi hồ sơ gia sư. Lý do: ' + p.reason!.slice(0, 150),
        'review',
      );
    }
    await refreshRating(cx, r.tutorId);
    await audit(
      cx,
      admin.id,
      p.visible ? 'review.show' : 'review.hide',
      'review',
      id,
      p.reason || '',
    );
  });
  return { ok: true };
}
const dismissInput = z.object({ status: z.literal('dismissed'), note: clean(300).optional() });
export async function dismissReport(admin: User, id: number, raw: unknown) {
  const p = dismissInput.parse(raw);
  const r = await write(
    "UPDATE review_reports SET Status='dismissed',AdminNote=?,ResolvedAt=CURRENT_TIMESTAMP WHERE ReportID=? AND Status='open'",
    [p.note || 'Nội dung không vi phạm.', id],
  );
  if (!r.affectedRows) throw new HttpError(404, 'Báo cáo không còn ở trạng thái chờ xử lý.');
  await audit(undefined, admin.id, 'report.dismiss', 'report', id, p.note || '');
  return { ok: true };
}
