import express from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { PoolConnection } from 'mysql2/promise';
import { db, one, rows, tx, write } from './db.js';
import { gate } from './auth.js';
import { idSchema } from './catalog.js';
import { HttpError, type User } from './domain.js';
import {
  getJournal,
  journalMember,
  journalSelect,
  journalShape,
  journalActiveChild,
} from './journal.js';
import { notify } from './bookings.js';
import { deletePrivate, putPrivate, readPrivate } from './private-objects.js';
import { queuePrivateDelete } from './privacy.js';
import { unpackLearningUpload } from './learning-upload.js';
import { homeworkUploadLimit, verifyHomeworkFile } from './homework-files.js';

export async function ensureHomework() {
  await db.query(`CREATE TABLE IF NOT EXISTS homework_details (
    request_id INT PRIMARY KEY,
    assignment_key CHAR(36) NULL, assignment_name VARCHAR(160) NULL,
    assignment_mime VARCHAR(100) NULL, assignment_bytes INT UNSIGNED NULL,
    submission_key CHAR(36) NULL, submission_name VARCHAR(160) NULL,
    submission_mime VARCHAR(100) NULL, submission_bytes INT UNSIGNED NULL,
    submission_note VARCHAR(1500) NOT NULL DEFAULT '',
    submitted_at DATETIME NULL, submitted_late BOOLEAN NOT NULL DEFAULT FALSE,
    attempt INT UNSIGNED NOT NULL DEFAULT 0,
    score DECIMAL(4,2) NULL, review_feedback VARCHAR(1500) NOT NULL DEFAULT '', reviewed_at DATETIME NULL,
    CONSTRAINT fk_homework_log FOREIGN KEY(request_id) REFERENCES lesson_logs(RequestID) ON DELETE CASCADE,
    CHECK(score IS NULL OR score BETWEEN 0 AND 10)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

const todayVn = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const dueLate =
  'l.HomeworkDue IS NOT NULL AND l.HomeworkDue<DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 HOUR))';
const scope = (u: User) =>
  (u.role === 'tutor' ? 't.UserID=?' : 'r.StudentUserID=?') +
  " AND r.Status='completed' AND l.HomeworkTitle<>'' AND l.HomeworkStatus<>'none' AND " +
  journalActiveChild;
const from = journalSelect.slice(journalSelect.indexOf(' FROM lesson_logs'));
const filters = z
  .object({
    subjectId: idSchema.optional(),
    learner: z
      .string()
      .regex(/^(?:self|[1-9]\d{0,15}|[1-9]\d{0,9}:(?:self|[1-9]\d{0,15}))$/)
      .optional(),
    status: z.enum(['assigned', 'submitted', 'done', 'redo', 'overdue', 'late']).optional(),
    bookingId: idSchema.optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .strict();

async function listHomework(u: User, raw: unknown) {
  const q = filters.parse(raw);
  const base = ' WHERE ' + scope(u);
  const subjects = await rows(
    'SELECT DISTINCT r.SubjectID id,m.SubjectName name' + from + base + ' ORDER BY name',
    [u.id],
  );
  const learnerRows = await rows(
    'SELECT DISTINCT r.StudentUserID studentId,su.FullName studentName,bc.child_id childId,fc.nickname childNickname' +
      from +
      base +
      ' ORDER BY studentName,childId',
    [u.id],
  );
  const learners = learnerRows.map((x) =>
    u.role === 'student'
      ? { key: String(x.childId ?? 'self'), label: x.childNickname || 'Tài khoản chính' }
      : {
          key: x.studentId + ':' + (x.childId ?? 'self'),
          label: x.studentName + (x.childId ? ' · Hồ sơ con #' + x.childId : ''),
        },
  );
  const args: unknown[] = [u.id];
  let where = base;
  if (q.subjectId) {
    where += ' AND r.SubjectID=?';
    args.push(q.subjectId);
  }
  if (q.learner) {
    // Only selectors among the caller's own authorized population are accepted.
    if (!learners.some((l) => l.key === q.learner))
      throw new HttpError(404, 'Không tìm thấy hồ sơ học tập.');
    const [student, child] = u.role === 'tutor' ? q.learner.split(':') : [String(u.id), q.learner];
    where += ' AND r.StudentUserID=? AND bc.child_id <=> ?';
    args.push(Number(student), child === 'self' ? null : Number(child));
  }
  if (q.bookingId) {
    where += ' AND r.RequestID=?';
    args.push(q.bookingId);
  }
  const counts = await one(
    "SELECT COUNT(*) total,SUM(l.HomeworkStatus='assigned') assigned,SUM(l.HomeworkStatus='submitted') submitted,SUM(l.HomeworkStatus='done') done,SUM(l.HomeworkStatus='redo') redo,SUM(l.HomeworkStatus IN ('assigned','redo') AND " +
      dueLate +
      ') overdue,SUM(COALESCE(h.submitted_late,0)=1) late' +
      from +
      where,
    args,
  );
  const summary = Object.fromEntries(
    ['total', 'assigned', 'submitted', 'done', 'redo', 'overdue', 'late'].map((k) => [
      k,
      Number(counts?.[k] || 0),
    ]),
  );
  if (q.status === 'late') where += ' AND h.submitted_late=1';
  else if (q.status === 'overdue')
    where += " AND l.HomeworkStatus IN ('assigned','redo') AND " + dueLate;
  else if (q.status) {
    where += ' AND l.HomeworkStatus=?';
    args.push(q.status);
  }
  const total = Number((await one('SELECT COUNT(*) n' + from + where, args))?.n || 0);
  const pages = Math.max(1, Math.ceil(total / 20)),
    page = Math.min(q.page, pages);
  const entries = (
    await rows(
      journalSelect +
        where +
        " ORDER BY FIELD(l.HomeworkStatus,'submitted','redo','assigned','done'), h.submitted_at DESC, l.HomeworkDue IS NULL, l.HomeworkDue ASC,l.LogID DESC LIMIT 20 OFFSET " +
        (page - 1) * 20,
      args,
    )
  ).map((x) => journalShape(x, u));
  return { entries, subjects, learners, summary, total, page, pages, today: todayVn() };
}

async function locked(u: User, id: number, cx: PoolConnection) {
  const booking = await journalMember(u, id, cx);
  if (booking.status !== 'completed') throw new HttpError(409, 'Buổi học chưa hoàn thành.');
  const log = await one(
    'SELECT HomeworkStatus status,HomeworkTitle title,HomeworkDue due FROM lesson_logs WHERE RequestID=? FOR UPDATE',
    [id],
    cx,
  );
  if (!log?.title || log.status === 'none') throw new HttpError(404, 'Không tìm thấy bài tập.');
  const details = await one(
    'SELECT * FROM homework_details WHERE request_id=? FOR UPDATE',
    [id],
    cx,
  );
  return { booking, log, details };
}

type SafeFile = Awaited<ReturnType<typeof verifyHomeworkFile>>;
async function withFile<T>(file: SafeFile | null, fn: (key: string | null) => Promise<T>) {
  const key = file ? await putPrivate('learning', file.data) : null;
  try {
    return await fn(key);
  } catch (e) {
    if (key) await deletePrivate('learning', key).catch(() => {});
    throw e;
  }
}
async function assignment(u: User, id: number, file: SafeFile | null) {
  await withFile(file, (key) =>
    tx(async (cx) => {
      const { booking, log, details } = await locked(u, id, cx);
      if (log.status !== 'assigned' || Number(details?.attempt || 0) > 0)
        throw new HttpError(409, 'Chỉ sửa tệp đề bài khi học sinh chưa nộp.');
      await queuePrivateDelete(cx, 'learning', details?.assignment_key || null);
      await write(
        `INSERT INTO homework_details(request_id,assignment_key,assignment_name,assignment_mime,assignment_bytes)
      VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE assignment_key=VALUES(assignment_key),assignment_name=VALUES(assignment_name),
      assignment_mime=VALUES(assignment_mime),assignment_bytes=VALUES(assignment_bytes)`,
        [id, key, file?.name ?? null, file?.mime ?? null, file?.data.length ?? null],
        cx,
      );
      if (key || details?.assignment_key)
        await notify(
          cx,
          booking.studentId,
          id,
          key ? 'Gia sư đã đính kèm tệp đề bài.' : 'Gia sư đã gỡ tệp đề bài.',
          'homework',
        );
    }),
  );
  return getJournal(u, id);
}

async function submit(u: User, id: number, note: string, file: SafeFile | null) {
  if (!file && !note) throw new HttpError(400, 'Hãy đính kèm bài làm hoặc nhập câu trả lời.');
  await withFile(file, (key) =>
    tx(async (cx) => {
      const { booking, log, details } = await locked(u, id, cx);
      // A previous manual mark, without a real submission, may be upgraded to a file.
      if (
        !['assigned', 'redo'].includes(log.status) &&
        !(log.status === 'submitted' && !Number(details?.attempt || 0))
      )
        throw new HttpError(409, 'Bài tập không ở trạng thái có thể nộp.');
      const late = log.due && String(log.due).slice(0, 10) < todayVn();
      await queuePrivateDelete(cx, 'learning', details?.submission_key || null);
      await write(
        `INSERT INTO homework_details(request_id,submission_key,submission_name,submission_mime,submission_bytes,
      submission_note,submitted_at,submitted_late,attempt,score,review_feedback,reviewed_at)
      VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(),?,1,NULL,'',NULL)
      ON DUPLICATE KEY UPDATE submission_key=VALUES(submission_key),submission_name=VALUES(submission_name),
      submission_mime=VALUES(submission_mime),submission_bytes=VALUES(submission_bytes),submission_note=VALUES(submission_note),
      submitted_at=VALUES(submitted_at),submitted_late=VALUES(submitted_late),attempt=attempt+1,score=NULL,review_feedback='',reviewed_at=NULL`,
        [
          id,
          key,
          file?.name ?? null,
          file?.mime ?? null,
          file?.data.length ?? null,
          note,
          late ? 1 : 0,
        ],
        cx,
      );
      await write("UPDATE lesson_logs SET HomeworkStatus='submitted' WHERE RequestID=?", [id], cx);
      await notify(
        cx,
        booking.tutorUserId,
        id,
        'Học sinh đã nộp bài tập' + (late ? ' (nộp trễ).' : '.') + ' Mở Quản lý bài tập để chấm.',
        'homework',
      );
    }),
  );
  return getJournal(u, id);
}

const reviewInput = z
  .object({
    status: z.enum(['done', 'redo']),
    attempt: z.number().int().min(0),
    score: z.number().min(0).max(10).nullable(),
    feedback: z.string().trim().max(1500),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.status === 'redo' && !v.feedback)
      ctx.addIssue({ code: 'custom', path: ['feedback'], message: 'Nhập lý do yêu cầu làm lại.' });
    if (v.status === 'done' && v.score === null && !v.feedback)
      ctx.addIssue({ code: 'custom', path: ['feedback'], message: 'Nhập điểm hoặc nhận xét.' });
  });
async function review(u: User, id: number, raw: unknown) {
  const p = reviewInput.parse(raw);
  await tx(async (cx) => {
    const { booking, log, details } = await locked(u, id, cx);
    if (log.status !== 'submitted' || Number(details?.attempt || 0) !== p.attempt)
      throw new HttpError(409, 'Bài vừa thay đổi trạng thái hoặc lượt nộp. Hãy tải lại.');
    await write(
      `INSERT INTO homework_details(request_id,score,review_feedback,reviewed_at)
      VALUES (?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE score=VALUES(score),review_feedback=VALUES(review_feedback),reviewed_at=VALUES(reviewed_at)`,
      [id, p.score, p.feedback],
      cx,
    );
    await write('UPDATE lesson_logs SET HomeworkStatus=? WHERE RequestID=?', [p.status, id], cx);
    await notify(
      cx,
      booking.studentId,
      id,
      p.status === 'done'
        ? 'Gia sư đã chấm và xác nhận hoàn thành bài tập.'
        : 'Gia sư yêu cầu làm lại bài tập; mở nhận xét để xem.',
      'homework',
    );
  });
  return getJournal(u, id);
}

async function download(u: User, id: number, kind: 'assignment' | 'submission') {
  return tx(async (cx) => {
    const { details } = await locked(u, id, cx);
    const key = details?.[kind + '_key'],
      name = details?.[kind + '_name'],
      mime = details?.[kind + '_mime'];
    if (!key || !name || !mime) throw new HttpError(404, 'Không tìm thấy tệp bài tập.');
    try {
      return { name, mime, data: await readPrivate('learning', key) };
    } catch {
      throw new HttpError(404, 'Không tìm thấy dữ liệu tệp.');
    }
  });
}

export const homeworkRouter = express.Router();
const who = (r: express.Response) => r.locals.user as User;
const pid = (q: express.Request) => idSchema.parse(q.params.id);
const limiter = rateLimit({
  windowMs: 60_000,
  limit: 16,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_q, r) => {
    r.status(429).json({ error: 'Bạn tải bài tập quá nhanh. Vui lòng chờ một chút.' });
  },
});
const rawUpload = express.raw({
  type: 'application/octet-stream',
  limit: homeworkUploadLimit,
  inflate: false,
});
const noteSchema = z.object({ note: z.string().trim().max(1500).default('') }).strict();
homeworkRouter.get('/homework', gate('student', 'tutor'), async (q, r) => {
  r.json(await listHomework(who(r), q.query));
});
homeworkRouter.put(
  '/bookings/:id/homework/assignment',
  gate('tutor'),
  limiter,
  rawUpload,
  async (q, r) => {
    const id = pid(q),
      u = who(r);
    await journalMember(u, id);
    const { meta, file } = unpackLearningUpload(q.body);
    const p = z
      .object({ name: z.string().max(150) })
      .strict()
      .parse(meta);
    r.json(await assignment(u, id, await verifyHomeworkFile(p.name, file)));
  },
);
homeworkRouter.delete('/bookings/:id/homework/assignment', gate('tutor'), async (q, r) => {
  r.json(await assignment(who(r), pid(q), null));
});
homeworkRouter.post(
  '/bookings/:id/homework/submission',
  gate('student'),
  limiter,
  rawUpload,
  async (q, r) => {
    const id = pid(q),
      u = who(r);
    await journalMember(u, id);
    if (Buffer.isBuffer(q.body)) {
      const { meta, file } = unpackLearningUpload(q.body);
      const p = noteSchema.extend({ name: z.string().max(150) }).parse(meta);
      r.json(await submit(u, id, p.note, await verifyHomeworkFile(p.name, file)));
    } else {
      const p = noteSchema.parse(q.body);
      r.json(await submit(u, id, p.note, null));
    }
  },
);
homeworkRouter.put('/bookings/:id/homework/review', gate('tutor'), async (q, r) => {
  r.json(await review(who(r), pid(q), q.body));
});
homeworkRouter.get('/bookings/:id/homework/file/:kind', gate('student', 'tutor'), async (q, r) => {
  const kind = z.enum(['assignment', 'submission']).parse(q.params.kind);
  const f = await download(who(r), pid(q), kind);
  r.attachment(f.name)
    .set({
      'Content-Type': f.mime,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    .send(f.data);
});
