import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { PoolConnection } from 'mysql2/promise';
import { gate, readUser } from './auth.js';
import { db, one, rows, tx, write } from './db.js';
import { audit } from './audit.js';
import { HttpError, type User } from './domain.js';

const table = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
export async function ensureCourses() {
  for (const sql of [
    `CREATE TABLE IF NOT EXISTS tc_courses(
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tutor_id INT NOT NULL,subject_id INT NOT NULL,title VARCHAR(140) NOT NULL,description VARCHAR(2000) NOT NULL,
    price_vnd INT UNSIGNED NOT NULL,state_revision INT UNSIGNED NOT NULL DEFAULT 1,
    status ENUM('draft','pending','published','archived','rejected') NOT NULL DEFAULT 'draft',
    review_note VARCHAR(500) NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_tc_course_status(status,id),INDEX idx_tc_course_tutor(tutor_id,id),
    FOREIGN KEY(tutor_id) REFERENCES tutors(TutorID) ON DELETE CASCADE,
    FOREIGN KEY(subject_id) REFERENCES subjects(SubjectID),
    CHECK(price_vnd<=500000000)
  ) ${table}`,
    `CREATE TABLE IF NOT EXISTS tc_course_lessons(
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,course_id INT NOT NULL,position SMALLINT UNSIGNED NOT NULL,
    title VARCHAR(140) NOT NULL,body VARCHAR(4000) NOT NULL,resource_url VARCHAR(1000) NULL,free_preview TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY uq_tc_course_position(course_id,position),
    FOREIGN KEY(course_id) REFERENCES tc_courses(id) ON DELETE CASCADE
  ) ${table}`,
    `CREATE TABLE IF NOT EXISTS tc_course_orders(
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,course_id INT NOT NULL,student_id INT NOT NULL,
    method ENUM('transfer-demo','demo') NOT NULL,reference VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    amount_vnd INT UNSIGNED NOT NULL,state ENUM('pending','paid','cancelled','expired') NOT NULL DEFAULT 'pending',
    active_key TINYINT NULL DEFAULT 1,expires_ms BIGINT UNSIGNED NOT NULL,
    started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,paid_at DATETIME NULL,
    UNIQUE KEY uq_tc_course_order_ref(reference),UNIQUE KEY uq_tc_course_order_active(course_id,student_id,active_key),
    FOREIGN KEY(course_id) REFERENCES tc_courses(id) ON DELETE CASCADE,
    FOREIGN KEY(student_id) REFERENCES users(UserID) ON DELETE CASCADE,CHECK(amount_vnd>0)
  ) ${table}`,
    `CREATE TABLE IF NOT EXISTS tc_course_receipts(
    order_id INT NOT NULL PRIMARY KEY,reported_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at DATETIME NULL,reviewer_id INT NULL,reason ENUM('not-found','wrong-amount','wrong-reference') NULL,
    FOREIGN KEY(order_id) REFERENCES tc_course_orders(id) ON DELETE CASCADE
  ) ${table}`,
    `CREATE TABLE IF NOT EXISTS tc_course_enrollments(
    course_id INT NOT NULL,student_id INT NOT NULL,order_id INT NULL,amount_vnd INT UNSIGNED NOT NULL,
    enrolled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(course_id,student_id),UNIQUE KEY uq_tc_course_enrollment_order(order_id),
    INDEX idx_tc_course_enroll_student(student_id,enrolled_at),
    FOREIGN KEY(course_id) REFERENCES tc_courses(id) ON DELETE CASCADE,
    FOREIGN KEY(student_id) REFERENCES users(UserID) ON DELETE CASCADE,
    FOREIGN KEY(order_id) REFERENCES tc_course_orders(id) ON DELETE SET NULL
  ) ${table}`,
  ])
    await db.query(sql);
}
type CourseStatus = 'draft' | 'pending' | 'published' | 'archived' | 'rejected';
type Course = {
  id: number;
  tutorId: number;
  tutorUserId: number;
  tutorName: string;
  active: number;
  tutorStatus: string;
  subjectId: number;
  subjectName: string;
  title: string;
  description: string;
  price: number;
  status: CourseStatus;
  revision: number;
  reviewNote: string | null;
  updatedAt: string;
  lessonsCount: number;
};
type Lesson = {
  id: number;
  title: string;
  body: string;
  resourceUrl: string | null;
  preview: number;
};
type Enrollment = { amount: number; enrolledAt: string };
type CourseReceipt = {
  reportedAt: string | null;
  reviewedAt: string | null;
  reason: 'not-found' | 'wrong-amount' | 'wrong-reference' | null;
};
type Order = CourseReceipt & {
  id: number;
  reference: string;
  amount: number;
  method: 'transfer-demo' | 'demo';
  state: 'pending' | 'paid' | 'cancelled' | 'expired';
  expiresMs: number;
  paidAt: string | null;
};
const courseSelect = `SELECT c.id,c.tutor_id tutorId,t.UserID tutorUserId,u.FullName tutorName,t.Status tutorStatus,u.IsActive active,
   c.subject_id subjectId,s.SubjectName subjectName,c.title,c.description,c.price_vnd price,c.status,c.state_revision revision,
   c.review_note reviewNote,c.updated_at updatedAt,(SELECT COUNT(*) FROM tc_course_lessons l WHERE l.course_id=c.id) lessonsCount
   FROM tc_courses c JOIN tutors t ON t.TutorID=c.tutor_id JOIN users u ON u.UserID=t.UserID JOIN subjects s ON s.SubjectID=c.subject_id`;
const lessonSelect =
  'SELECT id,title,body,resource_url resourceUrl,free_preview preview FROM tc_course_lessons WHERE course_id=? ORDER BY position,id';
const orderFields =
  'o.id,o.reference,o.amount_vnd amount,o.method,o.state,o.expires_ms expiresMs,o.paid_at paidAt,receipt.reported_at reportedAt,receipt.reviewed_at reviewedAt,receipt.reason';
const orderSource =
  ' FROM tc_course_orders o LEFT JOIN tc_course_receipts receipt ON receipt.order_id=o.id';
const orderSelect =
  'SELECT ' + orderFields + orderSource + ' WHERE o.course_id=? AND o.student_id=?';
const numericId = z.coerce.number().int().min(1).max(2147483647);
const revision = z.number().int().positive().max(2147483647);
const cleanUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'Chỉ nhận URL HTTPS hợp lệ.');
const courseInput = z
  .object({
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().min(8).max(2000),
    subjectId: numericId,
    price: z.number().int().min(0).max(500000000),
    lessons: z
      .array(
        z
          .object({
            title: z.string().trim().min(2).max(140),
            body: z.string().trim().max(2000),
            resourceUrl: cleanUrl,
            preview: z.boolean(),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();
const editInput = courseInput.extend({ revision });
const methodSchema = z.enum(['transfer-demo', 'demo', 'tutor-transfer-demo']);
const isManual = (ref: string) => ref.startsWith('KTR');
const manualReference = z.string().regex(/^KTR[0-9A-F]{24}$/);
const receiptReport = z
  .object({
    reference: manualReference,
    amount: z.number().int().min(1).max(500000000),
    accountCode: z.string().regex(/^DEMO-KTR[0-9A-F]{24}$/),
  })
  .strict();
const receiptDecision = z.discriminatedUnion('action', [
  z.object({ action: z.literal('received'), reference: manualReference }).strict(),
  z
    .object({
      action: z.literal('not-received'),
      reference: manualReference,
      reason: z.enum(['not-found', 'wrong-amount', 'wrong-reference']),
    })
    .strict(),
]);
const referenceSchema = z.string().regex(/^KTC[0-9A-F]{24}$/);
const courseId = (q: { params: { [x: string]: unknown } }) => numericId.parse(q.params.id);
const owner = (c: Course | undefined, u: User) => {
  if (!c || c.tutorUserId !== u.id) throw new HttpError(404, 'Không tìm thấy khóa học của bạn.');
  return c;
};
const published = (c: Course) =>
  c.status === 'published' && c.tutorStatus === 'approved' && !!c.active;
const publicCourse = (c: Course) => ({
  id: c.id,
  title: c.title,
  description: c.description,
  subjectId: c.subjectId,
  subjectName: c.subjectName,
  tutorId: c.tutorId,
  tutorName: c.tutorName,
  price: c.price,
  status: c.status,
  lessonsCount: c.lessonsCount,
});
async function currentCourse(id: number, cx?: PoolConnection, lock = false) {
  if (lock && !(await one('SELECT id FROM tc_courses WHERE id=? FOR UPDATE', [id], cx))) return;
  return one<Course>(courseSelect + ' WHERE c.id=?', [id], cx);
}
async function enrollment(id: number, studentId: number, cx?: PoolConnection) {
  return one<Enrollment>(
    'SELECT amount_vnd amount,enrolled_at enrolledAt FROM tc_course_enrollments WHERE course_id=? AND student_id=?',
    [id, studentId],
    cx,
  );
}
async function currentOrder(id: number, studentId: number, cx?: PoolConnection) {
  return one<Order>(orderSelect + ' AND active_key=1 LIMIT 1', [id, studentId], cx);
}
function orderView(o: Order) {
  return {
    reference: o.reference,
    amount: o.amount,
    currency: 'VND' as const,
    method: isManual(o.reference) ? 'tutor-transfer-demo' : o.method,
    state:
      o.state === 'pending' && !o.reportedAt && Number(o.expiresMs) <= Date.now()
        ? 'expired'
        : o.state,
    expiresAt: new Date(Number(o.expiresMs)).toISOString(),
    paidAt: o.paidAt,
    receipt: isManual(o.reference)
      ? { reportedAt: o.reportedAt, reviewedAt: o.reviewedAt, reason: o.reason }
      : undefined,
    ...(o.method === 'transfer-demo'
      ? { accountCode: 'DEMO-' + o.reference, transferMemo: o.reference }
      : {}),
  };
}
async function tutorSubject(userId: number, subjectId: number, cx: PoolConnection) {
  const t = await one<{ id: number }>(
    'SELECT t.TutorID id FROM tutors t JOIN tutor_subjects ts ON ts.TutorID=t.TutorID WHERE t.UserID=? AND ts.SubjectID=?',
    [userId, subjectId],
    cx,
  );
  if (!t) throw new HttpError(409, 'Chỉ chọn một môn trong hồ sơ gia sư của bạn.');
  return t.id;
}
async function setLessons(
  course: number,
  ls: z.infer<typeof courseInput>['lessons'],
  cx: PoolConnection,
) {
  await write('DELETE FROM tc_course_lessons WHERE course_id=?', [course], cx);
  for (const [i, l] of ls.entries())
    await write(
      'INSERT INTO tc_course_lessons(course_id,position,title,body,resource_url,free_preview) VALUES (?,?,?,?,?,?)',
      [course, i + 1, l.title, l.body, l.resourceUrl || null, l.preview ? 1 : 0],
      cx,
    );
}
async function enableEnrollment(
  cx: PoolConnection,
  id: number,
  u: User,
  amount: number,
  order?: number,
) {
  await write(
    'INSERT INTO tc_course_enrollments(course_id,student_id,order_id,amount_vnd) VALUES (?,?,?,?)',
    [id, u.id, order ?? null, amount],
    cx,
  );
}
function demoOnly() {
  if ((process.env.PAYMENT_MODE || 'demo') !== 'demo')
    throw new HttpError(
      503,
      'Thanh toán khóa học hiện chỉ hỗ trợ môi trường mô phỏng (PAYMENT_MODE=demo).',
    );
}
const canPayCourses = () => !process.env.PAYMENT_MODE || process.env.PAYMENT_MODE === 'demo';
export const coursesRouter = Router();
coursesRouter.get('/courses', async (q, r) => {
  const subject = q.query.subjectId ? numericId.parse(q.query.subjectId) : undefined;
  const keyword = z.string().trim().max(100).catch('').parse(q.query.q);
  // INSTR avoids interpreting user-entered percent and underscore as wildcards.
  const list = await rows<Course>(
    courseSelect +
      " WHERE c.status='published' AND t.Status='approved' AND u.IsActive=1" +
      (subject ? ' AND c.subject_id=?' : '') +
      (keyword
        ? ' AND (INSTR(c.title,?)>0 OR INSTR(s.SubjectName,?)>0 OR INSTR(u.FullName,?)>0)'
        : '') +
      ' ORDER BY c.id DESC LIMIT 100',
    [...(subject ? [subject] : []), ...(keyword ? [keyword, keyword, keyword] : [])],
  );
  r.json(list.map(publicCourse));
});
coursesRouter.get('/courses/:id', async (q, r) => {
  const id = courseId(q),
    u = await readUser(q),
    c = await currentCourse(id);
  const joined = u?.role === 'student' ? await enrollment(id, u.id) : undefined;
  const isTutor = !!u && u.role === 'tutor' && c?.tutorUserId === u.id;
  if (
    !c ||
    (!published(c) && !isTutor && !(joined && ['published', 'archived'].includes(c.status)))
  )
    throw new HttpError(404, 'Không tìm thấy khóa học.');
  const unlocked = isTutor || !!joined;
  const ls = await rows<Lesson>(lessonSelect, [id]);
  const done =
    joined && u
      ? new Set(
          (
            await rows(
              'SELECT p.lesson_id id FROM course_lesson_progress p JOIN tc_course_lessons l ON l.id=p.lesson_id WHERE p.student_id=? AND l.course_id=?',
              [u.id, id],
            )
          ).map((x) => Number(x.id)),
        )
      : null;
  const last =
    u?.role === 'student' && !joined
      ? await one<Order>(orderSelect + ' ORDER BY o.id DESC LIMIT 1', [id, u.id])
      : undefined;
  const o =
    last && (last.state === 'pending' || (isManual(last.reference) && !!last.reason))
      ? last
      : undefined;
  r.json({
    ...publicCourse(c),
    enrollment: joined || null,
    order: o ? orderView(o) : null,
    canEnroll: published(c),
    canPayCourses: canPayCourses(),
    lessons: ls.map((l) => {
      const canRead = unlocked || !!l.preview;
      return {
        id: l.id,
        title: l.title,
        preview: !!l.preview,
        locked: !canRead,
        ...(done ? { completed: done.has(l.id) } : {}),
        body: canRead ? l.body : null,
        resourceUrl: canRead ? l.resourceUrl : null,
      };
    }),
  });
});
coursesRouter.get('/courses/enrollments/mine', gate('student'), async (_q, r) => {
  const u = r.locals.user as User;
  const list = await rows<Course & Enrollment>(
    `SELECT c.*,e.amount_vnd amount,e.enrolled_at enrolledAt FROM (${courseSelect}) c
   JOIN tc_course_enrollments e ON e.course_id=c.id WHERE e.student_id=? ORDER BY e.enrolled_at DESC,c.id DESC LIMIT 100`,
    [u.id],
  );
  r.json(
    list.map((c) => ({
      ...publicCourse(c),
      enrollment: { amount: c.amount, enrolledAt: c.enrolledAt },
    })),
  );
});
coursesRouter.post('/courses/:id/enroll', gate('student'), async (q, r) => {
  const id = courseId(q),
    u = r.locals.user as User;
  const v = await tx(async (cx) => {
    const c = await currentCourse(id, cx, true);
    if (!c) throw new HttpError(404, 'Không tìm thấy khóa học.');
    const old = await enrollment(id, u.id, cx);
    if (old) return old;
    if (!published(c) || c.price !== 0)
      throw new HttpError(409, 'Khóa học này không mở đăng ký miễn phí.');
    await enableEnrollment(cx, id, u, 0);
    return enrollment(id, u.id, cx);
  });
  r.json(v);
});
coursesRouter.post('/courses/:id/checkout', gate('student'), async (q, r) => {
  const id = courseId(q),
    u = r.locals.user as User,
    { method } = z.object({ method: methodSchema }).strict().parse(q.body);
  demoOnly();
  const out = await tx(async (cx) => {
    const c = await currentCourse(id, cx, true);
    if (!c || !published(c)) throw new HttpError(404, 'Khóa học chưa mở đăng ký.');
    if (await enrollment(id, u.id, cx)) throw new HttpError(409, 'Bạn đã đăng ký khóa học này.');
    if (c.price <= 0) throw new HttpError(409, 'Khóa học miễn phí không cần thanh toán.');
    const o = await currentOrder(id, u.id, cx);
    if (o?.state === 'pending') {
      if (!o.reportedAt && Number(o.expiresMs) <= Date.now())
        await write(
          "UPDATE tc_course_orders SET state='expired',active_key=NULL WHERE id=?",
          [o.id],
          cx,
        );
      else if (orderView(o).method === method) return orderView(o);
      else throw new HttpError(409, 'Hủy giao dịch đang chờ trước khi đổi phương thức.');
    }
    const reference =
      (method === 'tutor-transfer-demo' ? 'KTR' : 'KTC') +
      randomBytes(12).toString('hex').toUpperCase();
    await write(
      'INSERT INTO tc_course_orders(course_id,student_id,method,reference,amount_vnd,expires_ms) VALUES (?,?,?,?,?,?)',
      [
        id,
        u.id,
        method === 'tutor-transfer-demo' ? 'transfer-demo' : method,
        reference,
        c.price,
        Date.now() + 15 * 60 * 1000,
      ],
      cx,
    );
    return orderView((await currentOrder(id, u.id, cx))!);
  });
  r.json(out);
});
coursesRouter.post('/courses/:id/checkout/confirm-demo', gate('student'), async (q, r) => {
  const id = courseId(q),
    u = r.locals.user as User;
  const p = z
    .object({
      reference: referenceSchema,
      amount: z.number().int().min(1).max(500000000).optional(),
      accountCode: z
        .string()
        .regex(/^DEMO-KTC[0-9A-F]{24}$/)
        .optional(),
    })
    .strict()
    .parse(q.body);
  demoOnly();
  const joined = await tx(async (cx) => {
    const c = await currentCourse(id, cx, true);
    if (!c) throw new HttpError(404, 'Không tìm thấy khóa học.');
    const o = await one<Order>(
      orderSelect + ' AND reference=? FOR UPDATE',
      [id, u.id, p.reference],
      cx,
    );
    if (!o) throw new HttpError(404, 'Không tìm thấy giao dịch của bạn.');
    if (
      o.method === 'transfer-demo' &&
      (p.amount !== o.amount || p.accountCode !== 'DEMO-' + o.reference)
    )
      throw new HttpError(409, 'Số tiền và mã tài khoản chuyển thử phải khớp giao dịch.');
    const registered = await enrollment(id, u.id, cx);
    if (o.state === 'paid' && registered) return registered;
    if (o.state !== 'pending' || Number(o.expiresMs) <= Date.now())
      throw new HttpError(409, 'Giao dịch không còn hiệu lực. Tạo giao dịch mới.');
    if (!published(c) || c.price !== o.amount || registered)
      throw new HttpError(409, 'Không thể xác nhận theo thông tin hiện tại của khóa học.');
    await write("UPDATE tc_course_orders SET state='paid',paid_at=NOW() WHERE id=?", [o.id], cx);
    await enableEnrollment(cx, id, u, o.amount, o.id);
    return enrollment(id, u.id, cx);
  });
  r.json(joined);
});
coursesRouter.post('/courses/:id/checkout/cancel', gate('student'), async (q, r) => {
  const id = courseId(q),
    u = r.locals.user as User;
  const { reference } = z
    .object({ reference: z.union([referenceSchema, manualReference]) })
    .strict()
    .parse(q.body);
  await tx(async (cx) => {
    if (!(await currentCourse(id, cx, true))) throw new HttpError(404, 'Không tìm thấy khóa học.');
    const o = await one<Order>(
      orderSelect + ' AND reference=? FOR UPDATE',
      [id, u.id, reference],
      cx,
    );
    if (!o) throw new HttpError(404, 'Không tìm thấy giao dịch của bạn.');
    if (o.state === 'paid')
      throw new HttpError(409, 'Không thể hủy giao dịch đã mô phỏng thành công.');
    if (o.reportedAt && o.state === 'pending')
      throw new HttpError(409, 'Phiếu đã gửi, hãy chờ gia sư xử lý.');
    if (o.state === 'pending')
      await write(
        "UPDATE tc_course_orders SET state='cancelled',active_key=NULL WHERE id=?",
        [o.id],
        cx,
      );
  });
  r.json({ ok: true });
});
coursesRouter.post('/courses/:id/checkout/report-transfer', gate('student'), async (q, r) => {
  const id = courseId(q),
    u = r.locals.user as User,
    p = receiptReport.parse(q.body);
  demoOnly();
  r.json(
    await tx(async (cx) => {
      const c = await currentCourse(id, cx, true);
      if (!c) throw new HttpError(404, 'Không tìm thấy khóa học.');
      const o = await one<Order>(
        orderSelect + ' AND o.reference=? FOR UPDATE',
        [id, u.id, p.reference],
        cx,
      );
      if (!o) throw new HttpError(404, 'Không tìm thấy phiếu của bạn.');
      if (o.amount !== p.amount || p.accountCode !== 'DEMO-' + o.reference)
        throw new HttpError(409, 'Số tiền hoặc mã tài khoản không khớp.');
      if (o.reportedAt) return orderView(o);
      if (
        o.state !== 'pending' ||
        Number(o.expiresMs) <= Date.now() ||
        !published(c) ||
        c.price !== o.amount ||
        (await enrollment(id, u.id, cx))
      )
        throw new HttpError(409, 'Phiếu hết hiệu lực hoặc khóa học không còn mở đăng ký.');
      await write('INSERT INTO tc_course_receipts(order_id) VALUES (?)', [o.id], cx);
      await write(
        "INSERT INTO notifications(UserID,Kind,Ref,Body) VALUES (?,'course-payment',?,?)",
        [
          c.tutorUserId,
          id,
          'Học viên báo đã chuyển học phí khóa học thử. Kiểm tra phiếu trong Học phí.',
        ],
        cx,
      );
      return orderView((await currentOrder(id, u.id, cx))!);
    }),
  );
});
coursesRouter.get('/tutor/course-transfers', gate('tutor'), async (_q, r) => {
  const u = r.locals.user as User;
  const items = await rows<
    Order & {
      courseId: number;
      courseTitle: string;
      studentName: string;
      courseState: CourseStatus;
      tutorStatus: string;
      active: number;
    }
  >(
    `SELECT ${orderFields},c.id courseId,c.title courseTitle,c.status courseState,t.Status tutorStatus,tu.IsActive active,s.FullName studentName${orderSource}
  JOIN tc_courses c ON c.id=o.course_id JOIN tutors t ON t.TutorID=c.tutor_id JOIN users tu ON tu.UserID=t.UserID JOIN users s ON s.UserID=o.student_id
  WHERE t.UserID=? AND receipt.reported_at IS NOT NULL
  ORDER BY CASE WHEN o.state='pending' THEN 0 ELSE 1 END,o.id DESC LIMIT 150`,
    [u.id],
  );
  r.json(
    items.map((o) => ({
      courseId: o.courseId,
      courseTitle: o.courseTitle,
      studentName: o.studentName,
      reference: o.reference,
      amount: o.amount,
      state: o.state,
      reportedAt: o.reportedAt,
      reason: o.reason,
      canReview: canPayCourses() && o.state === 'pending',
      canReceive: o.courseState === 'published' && o.tutorStatus === 'approved' && !!o.active,
    })),
  );
});
coursesRouter.post('/tutor/courses/:id/checkout/review-transfer', gate('tutor'), async (q, r) => {
  const id = courseId(q),
    u = r.locals.user as User,
    p = receiptDecision.parse(q.body);
  demoOnly();
  r.json(
    await tx(async (cx) => {
      const c = owner(await currentCourse(id, cx, true), u);
      const o = await one<Order & { studentId: number }>(
        'SELECT ' +
          orderFields +
          ',o.student_id studentId' +
          orderSource +
          ' WHERE o.course_id=? AND o.reference=? FOR UPDATE',
        [id, p.reference],
        cx,
      );
      if (!o || !o.reportedAt) throw new HttpError(404, 'Không tìm thấy phiếu học viên đã gửi.');
      const next = p.action === 'received' ? 'paid' : 'cancelled';
      const reason = p.action === 'not-received' ? p.reason : null;
      if (o.state !== 'pending') {
        if (o.state !== next || o.reason !== reason)
          throw new HttpError(409, 'Phiếu này đã được xử lý.');
        return { state: o.state };
      }
      if (next === 'paid') {
        if (!published(c) || c.price !== o.amount || (await enrollment(id, o.studentId, cx)))
          throw new HttpError(409, 'Khóa học hiện tại không cho phép ghi nhận phiếu này.');
        await write(
          'INSERT INTO tc_course_enrollments(course_id,student_id,order_id,amount_vnd) VALUES (?,?,?,?)',
          [id, o.studentId, o.id, o.amount],
          cx,
        );
      }
      await write(
        "UPDATE tc_course_orders SET state=?,active_key=?,paid_at=CASE WHEN ?='paid' THEN NOW() ELSE NULL END WHERE id=?",
        [next, next === 'paid' ? 1 : null, next, o.id],
        cx,
      );
      await write(
        'UPDATE tc_course_receipts SET reviewed_at=NOW(),reviewer_id=?,reason=? WHERE order_id=?',
        [u.id, reason, o.id],
        cx,
      );
      await write(
        "INSERT INTO notifications(UserID,Kind,Ref,Body) VALUES (?,'course-payment',?,?)",
        [
          o.studentId,
          id,
          next === 'paid'
            ? 'Gia sư đã ghi nhận học phí khóa học mô phỏng. Bạn có thể mở giáo trình.'
            : 'Gia sư báo chưa nhận học phí khóa học mô phỏng. Kiểm tra lại phiếu.',
        ],
        cx,
      );
      return { state: next };
    }),
  );
});
coursesRouter.get('/tutor/courses', gate('tutor'), async (_q, r) => {
  const u = r.locals.user as User;
  const list = await rows<Course>(courseSelect + ' WHERE t.UserID=? ORDER BY c.id DESC LIMIT 100', [
    u.id,
  ]);
  const subjects = await rows(
    'SELECT s.SubjectID id,s.SubjectName name FROM tutors t JOIN tutor_subjects ts ON ts.TutorID=t.TutorID JOIN subjects s ON s.SubjectID=ts.SubjectID WHERE t.UserID=? ORDER BY s.SubjectName',
    [u.id],
  );
  r.json({ items: list, subjects });
});
coursesRouter.get('/tutor/courses/:id', gate('tutor'), async (q, r) => {
  const id = courseId(q),
    c = owner(await currentCourse(id), r.locals.user as User);
  r.json({ ...c, lessons: await rows<Lesson>(lessonSelect, [id]) });
});
coursesRouter.post('/tutor/courses', gate('tutor'), async (q, r) => {
  const p = courseInput.parse(q.body),
    u = r.locals.user as User;
  const id = await tx(async (cx) => {
    const tutor = await tutorSubject(u.id, p.subjectId, cx);
    const x = await write(
      'INSERT INTO tc_courses(tutor_id,subject_id,title,description,price_vnd) VALUES (?,?,?,?,?)',
      [tutor, p.subjectId, p.title, p.description, p.price],
      cx,
    );
    await setLessons(x.insertId, p.lessons, cx);
    return x.insertId;
  });
  r.status(201).json({ id });
});
coursesRouter.put('/tutor/courses/:id', gate('tutor'), async (q, r) => {
  const id = courseId(q),
    p = editInput.parse(q.body),
    u = r.locals.user as User;
  await tx(async (cx) => {
    const c = owner(await currentCourse(id, cx, true), u);
    if (c.revision !== p.revision || !['draft', 'rejected'].includes(c.status))
      throw new HttpError(
        409,
        'Chỉ sửa được bản nháp hoặc khóa bị từ chối. Hãy tải lại bản mới nhất.',
      );
    await tutorSubject(u.id, p.subjectId, cx);
    await write(
      "UPDATE tc_courses SET subject_id=?,title=?,description=?,price_vnd=?,status='draft',review_note=NULL,state_revision=state_revision+1 WHERE id=?",
      [p.subjectId, p.title, p.description, p.price, id],
      cx,
    );
    await setLessons(id, p.lessons, cx);
  });
  r.json({ ok: true });
});
coursesRouter.post('/tutor/courses/:id/status', gate('tutor'), async (q, r) => {
  const id = courseId(q),
    u = r.locals.user as User,
    p = z
      .object({ action: z.enum(['submit', 'withdraw', 'archive']), revision })
      .strict()
      .parse(q.body);
  await tx(async (cx) => {
    const c = owner(await currentCourse(id, cx, true), u);
    if (c.revision !== p.revision) throw new HttpError(409, 'Khóa học vừa thay đổi. Hãy tải lại.');
    if (p.action === 'submit') {
      if (!['draft', 'rejected'].includes(c.status) || c.tutorStatus !== 'approved')
        throw new HttpError(
          409,
          'Hồ sơ gia sư cần được duyệt và khóa học phải là bản nháp hoặc bị từ chối.',
        );
      const ls = await rows<Lesson>(lessonSelect, [id], cx);
      if (!ls.length || ls.some((l) => !l.body && !l.resourceUrl))
        throw new HttpError(
          409,
          'Cần ít nhất một bài học; mỗi bài phải có nội dung hoặc tài liệu.',
        );
      await tutorSubject(u.id, c.subjectId, cx);
    } else if (p.action === 'withdraw' && c.status !== 'pending')
      throw new HttpError(409, 'Chỉ rút lại khóa đang chờ duyệt.');
    else if (p.action === 'archive' && c.status !== 'published')
      throw new HttpError(409, 'Chỉ lưu trữ khóa đang mở.');
    const next = ({ submit: 'pending', withdraw: 'draft', archive: 'archived' } as const)[p.action];
    if (next === 'archived')
      await write(
        "UPDATE tc_course_orders SET state='cancelled',active_key=NULL WHERE course_id=? AND state='pending'",
        [id],
        cx,
      );
    await write(
      'UPDATE tc_courses SET status=?,review_note=NULL,state_revision=state_revision+1 WHERE id=?',
      [next, id],
      cx,
    );
  });
  r.json({ ok: true });
});
coursesRouter.get('/admin/courses', gate('admin'), async (_q, r) => {
  r.json(
    await rows<Course>(
      courseSelect +
        " WHERE c.status IN ('pending','published','rejected','archived') ORDER BY (c.status='pending') DESC,c.id DESC LIMIT 100",
    ),
  );
});
coursesRouter.get('/admin/courses/:id', gate('admin'), async (q, r) => {
  const id = courseId(q),
    c = await currentCourse(id);
  if (!c || c.status === 'draft') throw new HttpError(404, 'Khóa học chưa gửi duyệt.');
  r.json({ ...c, lessons: await rows<Lesson>(lessonSelect, [id]) });
});
coursesRouter.post('/admin/courses/:id/review', gate('admin'), async (q, r) => {
  const id = courseId(q),
    u = r.locals.user as User,
    p = z
      .object({
        decision: z.enum(['publish', 'reject']),
        revision,
        note: z.string().trim().max(500),
      })
      .strict()
      .parse(q.body);
  if (p.decision === 'reject' && p.note.length < 5)
    throw new HttpError(400, 'Nhập lý do từ chối (tối thiểu 5 ký tự).');
  await tx(async (cx) => {
    const c = await currentCourse(id, cx, true);
    if (!c || c.status !== 'pending' || c.revision !== p.revision)
      throw new HttpError(409, 'Khóa học không còn ở trạng thái chờ duyệt.');
    if (p.decision === 'publish' && (c.tutorStatus !== 'approved' || !c.active))
      throw new HttpError(409, 'Gia sư không còn đủ điều kiện mở khóa học.');
    await write(
      'UPDATE tc_courses SET status=?,review_note=?,state_revision=state_revision+1 WHERE id=?',
      [p.decision === 'publish' ? 'published' : 'rejected', p.note || null, id],
      cx,
    );
    await audit(cx, u.id, 'course.' + p.decision, 'course', id, p.note);
  });
  r.json({ ok: true });
});
