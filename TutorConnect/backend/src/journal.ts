import { z } from 'zod';
import { one, rows, tx, write } from './db.js';
import { HttpError, vnInstant, type User } from './domain.js';
import { clean } from './catalog.js';
import type { PoolConnection } from 'mysql2/promise';
import { notify } from './bookings.js';
// Nhật ký học tập: chỉ học sinh/phụ huynh và gia sư của đúng yêu cầu học đó được đọc. Quản trị viên không đọc.
const text = (n: number) => clean(n).refine((s) => s.length >= 3, 'Cần ít nhất 3 ký tự.');
const logInput = z.object({
  covered: text(2000),
  improve: text(2000),
  nextGoal: text(1500),
  homeworkTitle: clean(200).optional(),
  homeworkDue: z
    .string()
    .regex(/^\d{4}-\d\d-\d\d$/)
    .nullish(),
});
const hwInput = z.object({ status: z.enum(['submitted', 'done', 'redo']) });
export const journalSelect = `SELECT l.LogID id,l.RequestID bookingId,l.Covered covered,l.Improve improve,l.NextGoal nextGoal,l.HomeworkTitle homeworkTitle,l.HomeworkDue homeworkDue,l.HomeworkStatus homeworkStatus,l.CreatedAt createdAt,l.UpdatedAt updatedAt,
 r.LessonDate date,LEFT(r.LessonTime,5) time,r.SubjectID subjectId,m.SubjectName subjectName,tu.FullName tutorName,su.FullName studentName,r.TutorID tutorId,bc.child_id childId,fc.nickname childNickname,r.StudentUserID studentId,
 h.assignment_name assignmentName,h.assignment_bytes assignmentBytes,
 h.submission_name submissionName,h.submission_bytes submissionBytes,h.submission_note submissionNote,
 h.submitted_at submittedAt,h.attempt attempt,h.submitted_late submittedLate,
 h.score homeworkScore,h.review_feedback reviewFeedback,h.reviewed_at reviewedAt
 FROM lesson_logs l JOIN tutor_requests r ON r.RequestID=l.RequestID JOIN subjects m ON m.SubjectID=r.SubjectID JOIN tutors t ON t.TutorID=r.TutorID JOIN users tu ON tu.UserID=t.UserID JOIN users su ON su.UserID=r.StudentUserID LEFT JOIN booking_children bc ON bc.request_id=r.RequestID LEFT JOIN family_children fc ON fc.id=bc.child_id LEFT JOIN homework_details h ON h.request_id=l.RequestID`;
export const journalActiveChild = `(bc.child_id IS NULL OR (fc.guardian_id=r.StudentUserID AND fc.withdrawn_at IS NULL
 AND EXISTS(SELECT 1 FROM family_consents co WHERE co.child_id=fc.id AND co.actor_id=r.StudentUserID AND co.action='grant' AND co.purpose='private_learning')))`;
export async function journalMember(u: User, id: number, cx?: PoolConnection) {
  const r = await one(
    'SELECT r.RequestID id,r.Status status,r.StudentUserID studentId,t.UserID tutorUserId,r.LessonDate date,LEFT(r.LessonTime,5) time FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID WHERE r.RequestID=?' +
      (cx ? ' FOR UPDATE' : ''),
    [id],
    cx,
  );
  if (
    !r ||
    !(
      (u.role === 'student' && u.id === r.studentId) ||
      (u.role === 'tutor' && u.id === r.tutorUserId)
    )
  )
    throw new HttpError(404, 'Không tìm thấy buổi học.');
  const active = await one(
    'SELECT f.id,f.guardian_id guardian,f.withdrawn_at withdrawn FROM booking_children bc JOIN family_children f ON f.id=bc.child_id WHERE bc.request_id=?' +
      (cx ? ' FOR UPDATE' : ''),
    [id],
    cx,
  );
  if (
    active &&
    (active.withdrawn ||
      Number(active.guardian) !== Number(r.studentId) ||
      !(await one(
        "SELECT id FROM family_consents WHERE child_id=? AND actor_id=? AND purpose='private_learning' AND action='grant' LIMIT 1",
        [active.id, r.studentId],
        cx,
      )))
  )
    throw new HttpError(404, 'Nhật ký này không còn khả dụng.');
  return r;
}
export function journalShape(x: any, u: User) {
  const {
    assignmentName,
    assignmentBytes,
    submissionName,
    submissionBytes,
    submissionNote,
    submittedAt,
    attempt,
    submittedLate,
    homeworkScore,
    reviewFeedback,
    reviewedAt,
    studentId,
    childId,
    childNickname,
    ...rest
  } = x;
  return {
    ...rest,
    ...(u.role === 'student'
      ? {
          childId,
          childNickname,
          learnerKey: String(childId ?? 'self'),
          learnerLabel: childNickname || 'Tài khoản chính',
        }
      : {
          learnerKey: studentId + ':' + (childId ?? 'self'),
          learnerLabel: x.studentName + (childId ? ' · Hồ sơ con #' + childId : ''),
        }),
    homeworkDue: x.homeworkDue ? String(x.homeworkDue).slice(0, 10) : null,
    date: x.date ? String(x.date).slice(0, 10) : null,
    homework: {
      assignment: assignmentName ? { name: assignmentName, bytes: Number(assignmentBytes) } : null,
      submission: submissionName ? { name: submissionName, bytes: Number(submissionBytes) } : null,
      note: submissionNote || '',
      submittedAt: submittedAt ? String(submittedAt).replace(' ', 'T') + 'Z' : null,
      attempt: Number(attempt || 0),
      late: !!submittedLate,
      score: homeworkScore == null ? null : Number(homeworkScore),
      feedback: reviewFeedback || '',
      reviewedAt: reviewedAt ? String(reviewedAt).replace(' ', 'T') + 'Z' : null,
    },
  };
}
export async function getJournal(u: User, id: number) {
  await journalMember(u, id);
  const x = await one(journalSelect + ' WHERE l.RequestID=? AND ' + journalActiveChild, [id]);
  return { entry: x ? journalShape(x, u) : null };
}
export async function saveJournal(u: User, id: number, raw: unknown) {
  if (u.role !== 'tutor') throw new HttpError(403, 'Chỉ gia sư của buổi học được ghi nhật ký.');
  const p = logInput.parse(raw);
  await tx(async (cx) => {
    const r = await journalMember(u, id, cx);
    if (r.status !== 'completed')
      throw new HttpError(409, 'Chỉ ghi nhật ký sau khi buổi học được đánh dấu hoàn thành.');
    const title = p.homeworkTitle || '',
      status = title ? 'assigned' : 'none';
    const old = await one(
      'SELECT HomeworkStatus s,HomeworkTitle t,HomeworkDue due FROM lesson_logs WHERE RequestID=? FOR UPDATE',
      [id],
      cx,
    );
    const attached =
      old &&
      (await one(
        'SELECT assignment_key assignmentKey,attempt,reviewed_at reviewedAt FROM homework_details WHERE request_id=? FOR UPDATE',
        [id],
        cx,
      ));
    if (
      attached &&
      (((attached.assignmentKey || attached.attempt || attached.reviewedAt) && old.t !== title) ||
        ((attached.attempt || attached.reviewedAt) &&
          (old.due || null) !== (p.homeworkDue || null)))
    )
      throw new HttpError(
        409,
        'Không đổi tên hoặc hạn của bài tập đã có tệp/nộp bài. Hãy giữ nguyên bài tập khi sửa nhật ký.',
      );
    // Đổi tiêu đề bài tập thì quay lại "đã giao"; giữ nguyên trạng thái nếu không đổi.
    const keep = old && old.t === title && title ? old.s : status;
    await write(
      'INSERT INTO lesson_logs (RequestID,Covered,Improve,NextGoal,HomeworkTitle,HomeworkDue,HomeworkStatus) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE Covered=VALUES(Covered),Improve=VALUES(Improve),NextGoal=VALUES(NextGoal),HomeworkTitle=VALUES(HomeworkTitle),HomeworkDue=VALUES(HomeworkDue),HomeworkStatus=VALUES(HomeworkStatus)',
      [id, p.covered, p.improve, p.nextGoal, title, p.homeworkDue || null, keep],
      cx,
    );
    await notify(
      cx,
      r.studentId,
      id,
      old
        ? 'Gia sư vừa cập nhật nhật ký buổi học.'
        : 'Gia sư đã ghi nhật ký buổi học mới. Mở để xem nhận xét và mục tiêu tiếp theo.',
      'journal',
    );
  });
  return getJournal(u, id);
}
export async function updateHomework(u: User, id: number, raw: unknown) {
  const p = hwInput.parse(raw);
  await tx(async (cx) => {
    const r = await journalMember(u, id, cx);
    const log = await one(
      'SELECT HomeworkStatus s,HomeworkTitle t,HomeworkDue due FROM lesson_logs WHERE RequestID=? FOR UPDATE',
      [id],
      cx,
    );
    if (!log || !log.t) throw new HttpError(404, 'Buổi học này chưa có bài tập.');
    if (r.status !== 'completed') throw new HttpError(409, 'Buổi học chưa hoàn thành.');
    const details = await one(
      'SELECT assignment_key,attempt,reviewed_at FROM homework_details WHERE request_id=? FOR UPDATE',
      [id],
      cx,
    );
    if (details && (details.assignment_key || details.attempt || details.reviewed_at))
      throw new HttpError(409, 'Hãy dùng chức năng nộp bài và chấm bài mới.');
    if (u.role === 'tutor' && p.status === 'submitted')
      throw new HttpError(403, 'Gia sư chỉ xác nhận hoặc yêu cầu sửa bài.');
    if (u.role === 'student' && p.status !== 'submitted')
      throw new HttpError(403, 'Học sinh chỉ đánh dấu đã nộp bài.');
    if (u.role === 'student' && !['assigned', 'redo'].includes(log.s))
      throw new HttpError(409, 'Bài tập không ở trạng thái cần nộp.');
    if (u.role === 'tutor' && log.s !== 'submitted')
      throw new HttpError(409, 'Chỉ duyệt được bài tập đã được nộp.');
    await write('UPDATE lesson_logs SET HomeworkStatus=? WHERE RequestID=?', [p.status, id], cx);
    await notify(
      cx,
      u.role === 'student' ? r.tutorUserId : r.studentId,
      id,
      u.role === 'student'
        ? 'Học sinh đã đánh dấu nộp bài tập.'
        : p.status === 'done'
          ? 'Gia sư đã xác nhận hoàn thành bài tập.'
          : 'Gia sư yêu cầu làm lại bài tập.',
      'journal',
    );
  });
  return getJournal(u, id);
}
// Dòng thời gian theo tài khoản; học sinh thấy toàn bộ buổi của mình, gia sư thấy các buổi do mình dạy.
export async function timeline(u: User, query: Record<string, unknown>) {
  if (u.role === 'admin') throw new HttpError(403, 'Quản trị viên không xem nhật ký học tập.');
  const filter = u.role === 'student' ? 'r.StudentUserID=?' : 't.UserID=?';
  const args: number[] = [u.id];
  let extra = '';
  const tutorId = Number(query.tutorId),
    subjectId = Number(query.subjectId);
  extra += ' AND ' + journalActiveChild;
  const childId = Number(query.childId);
  if (query.childId === 'self') extra += ' AND bc.child_id IS NULL';
  else if (Number.isSafeInteger(childId) && childId > 0) {
    extra += ' AND bc.child_id=?';
    args.push(childId);
  }
  if (Number.isInteger(tutorId) && tutorId > 0) {
    extra += ' AND r.TutorID=?';
    args.push(tutorId);
  }
  if (Number.isInteger(subjectId) && subjectId > 0) {
    extra += ' AND r.SubjectID=?';
    args.push(subjectId);
  }
  const entries = (
    await rows(
      journalSelect +
        ' WHERE ' +
        filter +
        extra +
        ' ORDER BY r.LessonDate DESC,r.LessonTime DESC,l.LogID DESC LIMIT 100',
      args,
    )
  ).map((x) => journalShape(x, u));
  let pendingLogs: any[] = [];
  if (u.role === 'tutor')
    pendingLogs = (
      await rows(
        "SELECT r.RequestID id,r.LessonDate date,LEFT(r.LessonTime,5) time,m.SubjectName subjectName,su.FullName studentName FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID JOIN subjects m ON m.SubjectID=r.SubjectID JOIN users su ON su.UserID=r.StudentUserID WHERE t.UserID=? AND r.Status='completed' AND NOT EXISTS(SELECT 1 FROM booking_children bc JOIN family_children c ON c.id=bc.child_id WHERE bc.request_id=r.RequestID AND c.withdrawn_at IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM lesson_logs l WHERE l.RequestID=r.RequestID) ORDER BY r.RequestID DESC LIMIT 50",
        [u.id],
      )
    ).map((x) => ({ ...x, date: x.date ? String(x.date).slice(0, 10) : null }));
  const open = entries.filter((e) => ['assigned', 'redo'].includes(e.homeworkStatus)).length;
  return { entries, pendingLogs, openHomework: open };
}
export const lessonEnds = (date: string, time: string) => vnInstant(date, time) + 3600000;
