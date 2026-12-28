import { Router } from 'express';
import { z } from 'zod';
import type { PoolConnection } from 'mysql2/promise';
import { db, one, rows, tx, write } from './db.js';
import { gate } from './auth.js';
import { HttpError, type User } from './domain.js';
import { lockChild } from './privacy.js';
import { notify } from './bookings.js';

const engine = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
export async function ensureLearningProgress() {
  for (const sql of [
    `CREATE TABLE IF NOT EXISTS learning_results (
      request_id INT PRIMARY KEY, assessment_title VARCHAR(140) NOT NULL DEFAULT '',
      score DECIMAL(4,2) NULL, comprehension TINYINT UNSIGNED NULL,
      participation TINYINT UNSIGNED NULL, punctuality ENUM('on_time','late') NULL,
      feedback VARCHAR(1500) NOT NULL DEFAULT '',
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (request_id) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,
      CHECK(score IS NULL OR (score>=0 AND score<=10)),
      CHECK(comprehension IS NULL OR comprehension BETWEEN 1 AND 5),
      CHECK(participation IS NULL OR participation BETWEEN 1 AND 5)
    ) ${engine}`,
    `CREATE TABLE IF NOT EXISTS learning_goals (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, student_id INT NOT NULL,
      child_id BIGINT UNSIGNED NULL, subject_id INT NULL,
      title VARCHAR(140) NOT NULL, unit VARCHAR(40) NOT NULL,
      target_value INT UNSIGNED NOT NULL, current_value INT UNSIGNED NOT NULL DEFAULT 0,
      deadline DATE NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_learning_goal_owner(student_id,child_id,id),
      FOREIGN KEY (student_id) REFERENCES users(UserID) ON DELETE CASCADE,
      FOREIGN KEY (child_id) REFERENCES family_children(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(SubjectID) ON DELETE SET NULL,
      CHECK(target_value BETWEEN 1 AND 10000), CHECK(current_value<=target_value)
    ) ${engine}`,
    `CREATE TABLE IF NOT EXISTS course_lesson_progress (
      student_id INT NOT NULL, lesson_id INT NOT NULL,
      completed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(student_id,lesson_id),
      FOREIGN KEY (student_id) REFERENCES users(UserID) ON DELETE CASCADE,
      FOREIGN KEY (lesson_id) REFERENCES tc_course_lessons(id) ON DELETE CASCADE
    ) ${engine}`,
  ])
    await db.query(sql);
}

const id = z.coerce.number().int().min(1).max(2147483647);
const child = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const validDate = (v: string) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(v) || v < '1001-01-01' || v > '9999-12-31') return false;
  const d = new Date(v + 'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v;
};
const date = z.string().refine(validDate, 'Ngày không hợp lệ.');
const nullableDate = date.nullable();
const grade = z.number().int().min(1).max(5).nullable();
export const resultInput = z
  .object({
    assessmentTitle: z.string().trim().max(140),
    score: z.number().min(0).max(10).nullable(),
    comprehension: grade,
    participation: grade,
    punctuality: z.enum(['on_time', 'late']).nullable(),
    feedback: z.string().trim().max(1500),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.score !== null && v.assessmentTitle.length < 2)
      ctx.addIssue({
        code: 'custom',
        path: ['assessmentTitle'],
        message: 'Nhập tên bài đánh giá khi có điểm.',
      });
    if (
      v.score === null &&
      v.comprehension === null &&
      v.participation === null &&
      v.punctuality === null &&
      !v.feedback
    )
      ctx.addIssue({
        code: 'custom',
        path: ['feedback'],
        message: 'Cần ít nhất một nội dung đánh giá.',
      });
  });

export const goalInput = z
  .object({
    title: z.string().trim().min(3).max(140),
    unit: z.string().trim().min(1).max(40),
    target: z.number().int().min(1).max(10000),
    current: z.number().int().min(0).max(10000),
    deadline: nullableDate,
    subjectId: id.nullable(),
  })
  .strict()
  .refine((v) => v.current <= v.target, 'Tiến độ không được vượt quá mục tiêu.');

const activeChild = `(bc.child_id IS NULL OR (fc.guardian_id=r.StudentUserID AND fc.withdrawn_at IS NULL
  AND EXISTS(SELECT 1 FROM family_consents co WHERE co.child_id=fc.id AND co.action='grant' AND co.purpose='private_learning')))`;
const bookingFrom = ` FROM tutor_requests r
  JOIN tutors t ON t.TutorID=r.TutorID
  JOIN users su ON su.UserID=r.StudentUserID JOIN users tu ON tu.UserID=t.UserID
  JOIN subjects s ON s.SubjectID=r.SubjectID
  LEFT JOIN booking_children bc ON bc.request_id=r.RequestID
  LEFT JOIN family_children fc ON fc.id=bc.child_id
  LEFT JOIN lesson_logs l ON l.RequestID=r.RequestID
  LEFT JOIN learning_results a ON a.request_id=r.RequestID
  LEFT JOIN homework_details h ON h.request_id=r.RequestID`;
const roleFilter = (u: User) => (u.role === 'student' ? 'r.StudentUserID=?' : 't.UserID=?');

function dateRange(from?: string, to?: string) {
  const now = new Date(Date.now() + 7 * 3600000);
  const end = to || now.toISOString().slice(0, 10);
  const start =
    from ||
    new Date(new Date(end + 'T00:00:00Z').getTime() - 89 * 86400000).toISOString().slice(0, 10);
  const days = (+new Date(end + 'T00:00:00Z') - +new Date(start + 'T00:00:00Z')) / 86400000;
  if (days < 0 || days > 365) throw new HttpError(400, 'Chọn khoảng ngày không quá 366 ngày.');
  return { start, end, days };
}
type Learner = { key: string; label: string; studentId: number; childId: number | null };
async function options(u: User) {
  const result: Learner[] = [];
  if (u.role === 'student') {
    result.push({ key: 'self', label: 'Tài khoản của tôi', studentId: u.id, childId: null });
    for (const c of await rows(
      `SELECT fc.id,fc.nickname FROM family_children fc
      WHERE fc.guardian_id=? AND fc.withdrawn_at IS NULL AND EXISTS (SELECT 1 FROM family_consents co
      WHERE co.child_id=fc.id AND co.action='grant' AND co.purpose='private_learning') ORDER BY fc.id`,
      [u.id],
    )) {
      result.push({ key: String(c.id), label: c.nickname, studentId: u.id, childId: Number(c.id) });
    }
  } else {
    for (const r of await rows(
      `SELECT DISTINCT r.StudentUserID studentId,su.FullName name,bc.child_id childId` +
        bookingFrom +
        ` WHERE t.UserID=? AND ${activeChild} AND r.Status IN ('accepted','completed') ORDER BY su.FullName,bc.child_id`,
      [u.id],
    )) {
      result.push({
        key: r.studentId + ':' + (r.childId ?? 'self'),
        label: r.name + (r.childId ? ' · Hồ sơ con #' + r.childId : ''),
        studentId: Number(r.studentId),
        childId: r.childId === null ? null : Number(r.childId),
      });
    }
  }
  return result;
}
async function report(u: User, raw: unknown) {
  const q = z
    .object({
      learner: z.string().max(60).optional(),
      subjectId: id.optional(),
      from: date.optional(),
      to: date.optional(),
      bookingId: id.optional(),
    })
    .strict()
    .parse(raw);
  const learners = await options(u);
  const focused = q.bookingId
    ? await one(
        'SELECT r.StudentUserID studentId,bc.child_id childId,r.LessonDate date' +
          bookingFrom +
          ` WHERE ${roleFilter(u)} AND r.RequestID=? AND ${activeChild} AND r.Status IN ('accepted','completed')`,
        [u.id, q.bookingId],
      )
    : undefined;
  if (q.bookingId && !focused) throw new HttpError(404, 'Không tìm thấy buổi học được phép xem.');
  const requested =
    q.learner ||
    (focused
      ? u.role === 'student'
        ? String(focused.childId ?? 'self')
        : focused.studentId + ':' + (focused.childId ?? 'self')
      : undefined);
  const standard = dateRange(q.from, q.to);
  const range =
    focused?.date &&
    !q.from &&
    !q.to &&
    (focused.date < standard.start || focused.date > standard.end)
      ? dateRange(undefined, focused.date)
      : standard;
  const selected = requested ? learners.find((l) => l.key === requested) : learners[0];
  if (requested && !selected)
    throw new HttpError(404, 'Không tìm thấy hồ sơ học tập được phép xem.');
  const empty = {
    planned: 0,
    completed: 0,
    logs: 0,
    homework: 0,
    homeworkDone: 0,
    homeworkScored: 0,
    homeworkAverage: null,
    scored: 0,
    average: null,
    assessed: 0,
  };
  if (!selected)
    return {
      learners,
      selected: null,
      subjects: [],
      range,
      metrics: empty,
      days: [],
      sessions: [],
      sessionCount: 0,
      goals: [],
      courses: [],
    };
  const params: any[] = [u.id, selected.studentId];
  let scope = ` WHERE ${roleFilter(u)} AND r.StudentUserID=? AND ${activeChild} AND r.Status IN ('accepted','completed')`;
  if (selected.childId === null) scope += ' AND bc.child_id IS NULL';
  else {
    scope += ' AND bc.child_id=?';
    params.push(selected.childId);
  }
  const subjects = await rows<{ id: number; name: string }>(
    'SELECT DISTINCT r.SubjectID id,s.SubjectName name' + bookingFrom + scope + ' ORDER BY name',
    params,
  );
  if (u.role === 'student') {
    const extra = await rows<{ id: number; name: string }>(
      `SELECT DISTINCT s.SubjectID id,s.SubjectName name FROM learning_goals g JOIN subjects s ON s.SubjectID=g.subject_id
      WHERE g.student_id=? AND g.child_id <=> ? AND (g.child_id IS NULL OR EXISTS(SELECT 1 FROM family_children f
      WHERE f.id=g.child_id AND f.guardian_id=g.student_id AND f.withdrawn_at IS NULL))`,
      [u.id, selected.childId],
    );
    if (selected.childId === null)
      extra.push(
        ...(await rows<{ id: number; name: string }>(
          `SELECT DISTINCT s.SubjectID id,s.SubjectName name FROM tc_course_enrollments e
      JOIN tc_courses c ON c.id=e.course_id JOIN subjects s ON s.SubjectID=c.subject_id
      WHERE e.student_id=? AND c.status IN ('published','archived')`,
          [u.id],
        )),
      );
    for (const x of extra) if (!subjects.some((y) => y.id === x.id)) subjects.push(x);
    subjects.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }
  if (q.subjectId) {
    scope += ' AND r.SubjectID=?';
    params.push(q.subjectId);
  }
  const dates = scope + ' AND r.LessonDate BETWEEN ? AND ?';
  const args = [...params, range.start, range.end];
  const fields = `COUNT(*) planned,SUM(r.Status='completed') completed,
    SUM(r.Status='completed' AND l.RequestID IS NOT NULL) logs,
    SUM(r.Status='completed' AND COALESCE(l.HomeworkStatus,'none')<>'none') homework,
    SUM(r.Status='completed' AND COALESCE(l.HomeworkStatus,'none')='done') homeworkDone,
    COUNT(CASE WHEN r.Status='completed' AND l.HomeworkStatus='done' THEN h.score END) homeworkScored,
    AVG(CASE WHEN r.Status='completed' AND l.HomeworkStatus='done' THEN h.score END) homeworkAverage,
    COUNT(CASE WHEN r.Status='completed' THEN a.score END) scored,
    AVG(CASE WHEN r.Status='completed' THEN a.score END) average,
    SUM(r.Status='completed' AND a.request_id IS NOT NULL) assessed`;
  const numeric = (x: Record<string, any>) => ({
    planned: Number(x.planned || 0),
    completed: Number(x.completed || 0),
    logs: Number(x.logs || 0),
    homework: Number(x.homework || 0),
    homeworkDone: Number(x.homeworkDone || 0),
    homeworkScored: Number(x.homeworkScored || 0),
    homeworkAverage: x.homeworkAverage == null ? null : Number(x.homeworkAverage),
    scored: Number(x.scored || 0),
    average: x.average === null || x.average === undefined ? null : Number(x.average),
    assessed: Number(x.assessed || 0),
  });
  const metrics = numeric((await one('SELECT ' + fields + bookingFrom + dates, args)) || {});
  const days = (
    await rows(
      'SELECT r.LessonDate date,' +
        fields +
        bookingFrom +
        dates +
        ' GROUP BY r.LessonDate ORDER BY r.LessonDate',
      args,
    )
  ).map((x) => ({ date: x.date, ...numeric(x) }));
  const sessions = await rows(
    `SELECT r.RequestID id,r.LessonDate date,LEFT(r.LessonTime,5) time,
    r.Status status,r.SubjectID subjectId,s.SubjectName subjectName,tu.FullName tutorName,
    l.HomeworkTitle homeworkTitle,l.HomeworkStatus homeworkStatus,l.HomeworkDue homeworkDue,
    h.score homeworkScore,h.attempt homeworkAttempt,h.review_feedback homeworkFeedback,h.submitted_late homeworkLate,
    a.request_id IS NOT NULL hasResult,a.assessment_title assessmentTitle,a.score,a.comprehension,a.participation,a.punctuality,
    a.feedback,a.updated_at updatedAt` +
      bookingFrom +
      dates +
      ' ORDER BY r.LessonDate DESC,r.LessonTime DESC,r.RequestID DESC LIMIT 150',
    args,
  );
  const goals =
    u.role === 'student'
      ? await rows(
          `SELECT g.id,g.title,g.unit,g.target_value target,g.current_value current,g.deadline,g.subject_id subjectId,s.SubjectName subjectName
    FROM learning_goals g LEFT JOIN subjects s ON s.SubjectID=g.subject_id WHERE g.student_id=? AND g.child_id <=> ?
      AND (g.child_id IS NULL OR EXISTS(SELECT 1 FROM family_children f WHERE f.id=g.child_id AND f.guardian_id=g.student_id AND f.withdrawn_at IS NULL
        AND EXISTS(SELECT 1 FROM family_consents co WHERE co.child_id=f.id AND co.purpose='private_learning' AND co.action='grant')))` +
            (q.subjectId ? ' AND g.subject_id=?' : '') +
            ' ORDER BY g.current_value=g.target_value,g.deadline IS NULL,g.deadline,g.id DESC LIMIT 100',
          [u.id, selected.childId, ...(q.subjectId ? [q.subjectId] : [])],
        )
      : [];
  const courses =
    u.role === 'student' && selected.childId === null
      ? await rows(
          `SELECT c.id,c.title,s.SubjectName subjectName,
    (SELECT COUNT(*) FROM tc_course_lessons ls WHERE ls.course_id=c.id) total,
    (SELECT COUNT(*) FROM tc_course_lessons ls JOIN course_lesson_progress p ON p.lesson_id=ls.id AND p.student_id=e.student_id WHERE ls.course_id=c.id) completed
    FROM tc_course_enrollments e JOIN tc_courses c ON c.id=e.course_id JOIN subjects s ON s.SubjectID=c.subject_id
    WHERE e.student_id=? AND c.status IN ('published','archived')` +
            (q.subjectId ? ' AND c.subject_id=?' : '') +
            ' ORDER BY e.enrolled_at DESC LIMIT 100',
          [u.id, ...(q.subjectId ? [q.subjectId] : [])],
        )
      : [];
  // Do not send other learners' identifiers in a tutor's view, beyond existing booking scope and opaque selector key.
  return {
    learners: learners.map(({ key, label }) => ({ key, label })),
    selected: { key: selected.key, label: selected.label },
    subjects,
    range,
    metrics,
    days,
    sessions: sessions.map((x) => ({
      ...x,
      score: x.score === null ? null : Number(x.score),
      homeworkScore: x.homeworkScore == null ? null : Number(x.homeworkScore),
      homeworkAttempt: Number(x.homeworkAttempt || 0),
      homeworkLate: !!x.homeworkLate,
      hasResult: !!x.hasResult,
    })),
    sessionCount: metrics.planned,
    goals,
    courses,
  };
}
async function resultMember(u: User, request: number, cx: PoolConnection) {
  const r = await one(
    `SELECT r.Status status,r.StudentUserID studentId,bc.child_id childId
    FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID
    LEFT JOIN booking_children bc ON bc.request_id=r.RequestID
    WHERE r.RequestID=? AND t.UserID=? FOR UPDATE`,
    [request, u.id],
    cx,
  );
  if (!r) throw new HttpError(404, 'Không tìm thấy buổi học của bạn.');
  if (r.childId !== null) await activeGoalChild(Number(r.studentId), Number(r.childId), cx);
  if (r.status !== 'completed')
    throw new HttpError(409, 'Chỉ ghi kết quả sau khi hoàn thành buổi học.');
  return r;
}
async function activeGoalChild(owner: number, profile: number, cx: PoolConnection) {
  await lockChild(owner, profile, cx);
  if (
    !(await one(
      "SELECT id FROM family_consents WHERE child_id=? AND actor_id=? AND purpose='private_learning' AND action='grant' LIMIT 1",
      [profile, owner],
      cx,
    ))
  )
    throw new HttpError(404, 'Không tìm thấy hồ sơ có đồng ý học tập.');
}
async function goalChild(u: User, raw: string | null, cx: PoolConnection) {
  if (raw === null || raw === 'self') return null;
  const n = child.parse(raw);
  await activeGoalChild(u.id, n, cx);
  return n;
}
async function goalMember(u: User, goal: number, cx: PoolConnection) {
  const record = await one(
    'SELECT id,child_id childId,target_value target FROM learning_goals WHERE id=? AND student_id=?',
    [goal, u.id],
    cx,
  );
  if (!record) throw new HttpError(404, 'Không tìm thấy mục tiêu.');
  if (record.childId !== null) await activeGoalChild(u.id, Number(record.childId), cx);
  const locked = await one(
    'SELECT id FROM learning_goals WHERE id=? AND student_id=? FOR UPDATE',
    [goal, u.id],
    cx,
  );
  if (!locked) throw new HttpError(404, 'Không tìm thấy mục tiêu.');
  return record;
}
export const learningProgressRouter = Router();
const me = (r: { locals: Record<string, any> }) => r.locals.user as User;
learningProgressRouter.get('/learning-progress', gate('student', 'tutor'), async (q, r) =>
  r.json(await report(me(r), q.query)),
);
learningProgressRouter.put('/learning-progress/results/:id', gate('tutor'), async (q, r) => {
  const u = me(r),
    request = id.parse(q.params.id),
    p = resultInput.parse(q.body);
  await tx(async (cx) => {
    const b = await resultMember(u, request, cx);
    await write(
      `INSERT INTO learning_results(request_id,assessment_title,score,comprehension,participation,punctuality,feedback)
      VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE assessment_title=VALUES(assessment_title),score=VALUES(score),
      comprehension=VALUES(comprehension),participation=VALUES(participation),punctuality=VALUES(punctuality),feedback=VALUES(feedback)`,
      [
        request,
        p.assessmentTitle,
        p.score,
        p.comprehension,
        p.participation,
        p.punctuality,
        p.feedback,
      ],
      cx,
    );
    await notify(cx, b.studentId, request, 'Gia sư vừa cập nhật kết quả học tập.', 'progress');
  });
  r.json({ ok: true });
});
learningProgressRouter.delete('/learning-progress/results/:id', gate('tutor'), async (q, r) => {
  const request = id.parse(q.params.id);
  await tx(async (cx) => {
    await resultMember(me(r), request, cx);
    await write('DELETE FROM learning_results WHERE request_id=?', [request], cx);
  });
  r.json({ ok: true });
});
learningProgressRouter.post('/learning-progress/goals', gate('student'), async (q, r) => {
  const u = me(r),
    { learner, ...rest } = z
      .object({ learner: z.string().max(60) })
      .passthrough()
      .parse(q.body),
    p = goalInput.parse(rest);
  const key = await tx(async (cx) => {
    await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [u.id], cx);
    const c = await goalChild(u, learner, cx);
    if (
      p.subjectId &&
      !(await one('SELECT SubjectID FROM subjects WHERE SubjectID=?', [p.subjectId], cx))
    )
      throw new HttpError(400, 'Môn học không hợp lệ.');
    const n = Number(
      (
        await one(
          'SELECT COUNT(*) n FROM learning_goals WHERE student_id=? AND child_id <=> ?',
          [u.id, c],
          cx,
        )
      )?.n,
    );
    if (n >= 100) throw new HttpError(409, 'Mỗi hồ sơ tối đa 100 mục tiêu.');
    return (
      await write(
        'INSERT INTO learning_goals(student_id,child_id,subject_id,title,unit,target_value,current_value,deadline) VALUES(?,?,?,?,?,?,?,?)',
        [u.id, c, p.subjectId, p.title, p.unit, p.target, p.current, p.deadline],
        cx,
      )
    ).insertId;
  });
  r.status(201).json({ id: key });
});
learningProgressRouter.put('/learning-progress/goals/:id', gate('student'), async (q, r) => {
  const u = me(r),
    key = id.parse(q.params.id),
    p = goalInput.parse(q.body);
  await tx(async (cx) => {
    await goalMember(u, key, cx);
    if (
      p.subjectId &&
      !(await one('SELECT SubjectID FROM subjects WHERE SubjectID=?', [p.subjectId], cx))
    )
      throw new HttpError(400, 'Môn học không hợp lệ.');
    await write(
      'UPDATE learning_goals SET subject_id=?,title=?,unit=?,target_value=?,current_value=?,deadline=? WHERE id=? AND student_id=?',
      [p.subjectId, p.title, p.unit, p.target, p.current, p.deadline, key, u.id],
      cx,
    );
  });
  r.json({ ok: true });
});
learningProgressRouter.delete('/learning-progress/goals/:id', gate('student'), async (q, r) => {
  const u = me(r),
    key = id.parse(q.params.id);
  await tx(async (cx) => {
    await goalMember(u, key, cx);
    await write('DELETE FROM learning_goals WHERE id=? AND student_id=?', [key, u.id], cx);
  });
  r.json({ ok: true });
});
learningProgressRouter.put(
  '/learning-progress/courses/:courseId/lessons/:lessonId',
  gate('student'),
  async (q, r) => {
    const u = me(r),
      course = id.parse(q.params.courseId),
      lesson = id.parse(q.params.lessonId);
    const { completed } = z.object({ completed: z.boolean() }).strict().parse(q.body);
    await tx(async (cx) => {
      const row = await one(
        `SELECT ls.id FROM tc_courses c JOIN tc_course_lessons ls ON ls.course_id=c.id
      JOIN tc_course_enrollments e ON e.course_id=c.id WHERE c.id=? AND ls.id=? AND e.student_id=?
      AND c.status IN ('published','archived') FOR UPDATE`,
        [course, lesson, u.id],
        cx,
      );
      if (!row) throw new HttpError(404, 'Không tìm thấy bài học bạn đã đăng ký.');
      if (completed)
        await write(
          'INSERT IGNORE INTO course_lesson_progress(student_id,lesson_id) VALUES(?,?)',
          [u.id, lesson],
          cx,
        );
      else
        await write(
          'DELETE FROM course_lesson_progress WHERE student_id=? AND lesson_id=?',
          [u.id, lesson],
          cx,
        );
    });
    r.json({ ok: true });
  },
);
