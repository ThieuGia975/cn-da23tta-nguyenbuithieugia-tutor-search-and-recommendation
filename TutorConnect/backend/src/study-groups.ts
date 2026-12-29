import { Router, type Response } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { gate, readUser } from './auth.js';
import { audit } from './audit.js';
import { reportLimit, trackSessionClosing } from './account-moderation.js';
import { db, one, rows, tx, write } from './db.js';
import { HttpError, type User } from './domain.js';

type Membership = 'invited' | 'accepted' | 'declined' | 'removed';
type Kind = 'chat' | 'material' | 'assignment';
type CaseStatus = 'open' | 'resolved' | 'dismissed';
type Group = {
  id: number;
  ownerId: number;
  subjectId: number;
  courseId: number | null;
  title: string;
  description: string;
  subject: string;
  owner: string;
  memberState: Membership | null;
  ownerActive: number;
};
const nt = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const id = z.coerce.number().int().positive().max(2_147_483_647);
const title = z.string().trim().min(2).max(120);
const reasons = ['harassment', 'spam', 'off_platform', 'privacy', 'other'] as const;
const user = (r: Response) => r.locals.user as User;
const path = '/study-groups';
const adminPath = '/admin/study-groups/reports';
const active = gate('student', 'tutor');
const tutor = gate('tutor');
const student = gate('student');
const admin = gate('admin');
const notFound = () =>
  new HttpError(404, 'Không tìm thấy nhóm học hoặc bạn không có quyền truy cập.');
const limits = (limit: number) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.' },
  });
const messageLimit = limits(36),
  recallLimit = limits(36),
  inviteLimit = limits(12),
  groupLimit = limits(10);
const groupFields =
  'g.id,g.tutor_user_id ownerId,g.subject_id subjectId,g.course_id courseId,g.title,g.description,s.SubjectName subject,u.FullName owner,u.IsActive ownerActive';
const groupFrom =
  ' FROM study_groups g JOIN users u ON u.UserID=g.tutor_user_id JOIN subjects s ON s.SubjectID=g.subject_id';
const groupJoin = ' LEFT JOIN study_group_members m ON m.group_id=g.id AND m.student_id=?';
export async function ensureStudyGroups() {
  await db.query(`CREATE TABLE IF NOT EXISTS study_groups (
   id INT AUTO_INCREMENT PRIMARY KEY,tutor_user_id INT NOT NULL,subject_id INT NOT NULL,course_id INT NULL,
   title VARCHAR(120) NOT NULL,description VARCHAR(600) NOT NULL DEFAULT '',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   KEY idx_study_owner (tutor_user_id,id),KEY idx_study_course (course_id,id),
   FOREIGN KEY(tutor_user_id) REFERENCES users(UserID) ON DELETE CASCADE,FOREIGN KEY(subject_id) REFERENCES subjects(SubjectID)
 ) ${nt}`);
  await db.query(`CREATE TABLE IF NOT EXISTS study_group_members (
   group_id INT NOT NULL,student_id INT NOT NULL,state ENUM('invited','accepted','declined','removed') NOT NULL,
   updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
   PRIMARY KEY(group_id,student_id),KEY idx_study_student(student_id,state,group_id),
   FOREIGN KEY(group_id) REFERENCES study_groups(id) ON DELETE CASCADE,FOREIGN KEY(student_id) REFERENCES users(UserID) ON DELETE CASCADE
 ) ${nt}`);
  await db.query(`CREATE TABLE IF NOT EXISTS study_group_entries (
   id INT AUTO_INCREMENT PRIMARY KEY,group_id INT NOT NULL,author_id INT NULL,
   kind ENUM('chat','material','assignment') NOT NULL,title VARCHAR(120) NOT NULL DEFAULT '',
   body VARCHAR(2000) NOT NULL DEFAULT '',link VARCHAR(1200) NULL,due DATE NULL,hidden TINYINT(1) NOT NULL DEFAULT 0,
   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,KEY idx_study_entry(group_id,hidden,id),
   FOREIGN KEY(group_id) REFERENCES study_groups(id) ON DELETE CASCADE,FOREIGN KEY(author_id) REFERENCES users(UserID) ON DELETE SET NULL
 ) ${nt}`);
  await db.query(`CREATE TABLE IF NOT EXISTS study_group_reports (
   id INT AUTO_INCREMENT PRIMARY KEY,entry_id INT NOT NULL,reporter_id INT NULL,
   reason ENUM('harassment','spam','off_platform','privacy','other') NOT NULL,description VARCHAR(600) NOT NULL,
   status ENUM('open','resolved','dismissed') NOT NULL DEFAULT 'open',decision_note VARCHAR(400) NOT NULL DEFAULT '',
   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,closed_at DATETIME NULL,
   UNIQUE KEY uq_study_reporter(entry_id,reporter_id),KEY idx_study_report_status(status,id),
   FOREIGN KEY(entry_id) REFERENCES study_group_entries(id) ON DELETE CASCADE,
   FOREIGN KEY(reporter_id) REFERENCES users(UserID) ON DELETE SET NULL
 ) ${nt}`);
  if (
    !(await one(
      "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='study_group_entries' AND COLUMN_NAME='recalled_at'",
    ))
  ) {
    await db.query(
      'ALTER TABLE study_group_entries ADD COLUMN recalled_at DATETIME(3) NULL DEFAULT NULL',
    );
  }
}
async function offeredSubjects(u: User, cx?: PoolConnection) {
  return rows<{ id: number; name: string }>(
    `SELECT s.SubjectID id,s.SubjectName name FROM tutors t JOIN tutor_subjects m ON m.TutorID=t.TutorID
 JOIN subjects s ON s.SubjectID=m.SubjectID WHERE t.UserID=? ORDER BY s.SubjectName`,
    [u.id],
    cx,
  );
}

async function courseOptions(u: User, cx?: PoolConnection) {
  return rows<{ id: number; title: string; subjectId: number }>(STUDY_COURSE_OPTIONS, [u.id], cx);
}
async function entitled(g: Group, studentId: number, cx?: PoolConnection) {
  if (!g.courseId) return true;
  return !!(await one(STUDY_ENROLLMENT, [g.courseId, g.ownerId, g.subjectId, studentId], cx));
}
// The course module owns enrollment and publication state. This module never creates enrollment.
const STUDY_COURSE_OPTIONS =
  "SELECT c.id,c.title,c.subject_id subjectId FROM tc_courses c JOIN tutors t ON t.TutorID=c.tutor_id WHERE t.UserID=? AND c.status='published' ORDER BY c.id DESC";
const STUDY_ENROLLMENT =
  'SELECT 1 FROM tc_courses c JOIN tutors t ON t.TutorID=c.tutor_id JOIN tc_course_enrollments e ON e.course_id=c.id WHERE c.id=? AND t.UserID=? AND c.subject_id=? AND e.student_id=?';

async function getGroup(
  u: User,
  groupId: number,
  cx?: PoolConnection,
  lock = false,
): Promise<Group> {
  if (lock && !(await one('SELECT id FROM study_groups WHERE id=? FOR UPDATE', [groupId], cx)))
    throw notFound();
  const g = await one<Group>(
    'SELECT ' + groupFields + ',m.state memberState' + groupFrom + groupJoin + ' WHERE g.id=?',
    [u.id, groupId],
    cx,
  );
  if (!g) throw notFound();
  return g;
}
function owns(u: User, g: Group) {
  return u.role === 'tutor' && g.ownerId === u.id;
}
function requireOwner(u: User, g: Group) {
  if (!owns(u, g)) throw notFound();
}
async function allowed(u: User, g: Group, cx?: PoolConnection) {
  if (owns(u, g)) return;
  if (
    u.role !== 'student' ||
    !g.ownerActive ||
    g.memberState !== 'accepted' ||
    !(await entitled(g, u.id, cx))
  )
    throw notFound();
}
async function listGroups(u: User) {
  const groups = await rows<Group>(
    'SELECT ' +
      groupFields +
      ',m.state memberState' +
      groupFrom +
      groupJoin +
      (u.role === 'tutor'
        ? ' WHERE g.tutor_user_id=?'
        : " WHERE m.state IN ('accepted','invited') AND u.IsActive=1") +
      ' ORDER BY g.id DESC LIMIT 100',
    [u.id, ...(u.role === 'tutor' ? [u.id] : [])],
  );
  if (u.role === 'tutor') return groups;
  // A student who no longer has a valid course enrollment cannot access that group.
  const checked = await Promise.all(
    groups.map(async (g) => (!g.courseId || (await entitled(g, u.id)) ? g : null)),
  );
  return checked.filter(Boolean);
}
const listEntries = (
  filter: string,
) => `SELECT e.id,e.kind,e.title,IF(e.recalled_at IS NULL,e.body,NULL) body,e.recalled_at IS NOT NULL recalled,e.link,e.due,e.created_at createdAt,e.author_id authorId,
 COALESCE(u.FullName,'Tài khoản đã rời hệ thống') author FROM study_group_entries e LEFT JOIN users u ON u.UserID=e.author_id
 WHERE e.group_id=? AND e.hidden=0 AND ${filter} ORDER BY e.id DESC LIMIT 100`;
async function detail(u: User, gid: number) {
  const g = await getGroup(u, gid);
  await allowed(u, g);
  const [chat, work] = await Promise.all([
    rows(listEntries("e.kind='chat'"), [gid]),
    rows(listEntries("e.kind IN ('material','assignment')"), [gid]),
  ]);
  const entries = [...chat, ...work].sort((a, b) => a.id - b.id);
  const members = await rows(
    `SELECT m.student_id id,u.FullName name,m.state FROM study_group_members m JOIN users u ON u.UserID=m.student_id
 WHERE m.group_id=? AND u.IsActive=1 AND ${owns(u, g) ? "m.state IN ('accepted','invited','declined')" : "m.state='accepted'"} ORDER BY m.updated_at DESC LIMIT 100`,
    [gid],
  );
  return { group: g, entries, members };
}
function safeLink(value: string) {
  try {
    const p = new URL(value);
    if (
      p.protocol !== 'https:' ||
      p.username ||
      p.password ||
      p.port ||
      !p.hostname.includes('.') ||
      p.hostname.endsWith('.localhost') ||
      p.hostname.endsWith('.local') ||
      /^[\d.]+$/.test(p.hostname) ||
      /[\u0000-\u0020\u007f]/.test(value)
    )
      return null;
    return p.href.length <= 1200 ? p.href : null;
  } catch {
    return null;
  }
}
const maybeLink = z
  .string()
  .trim()
  .max(1200)
  .transform((x) => (x ? safeLink(x) : ''))
  .refine((x): x is string => x !== null, {
    message: 'Chỉ chấp nhận liên kết tài liệu HTTPS hợp lệ.',
  })
  .optional();
const dueInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (x) => {
      const d = new Date(x + 'T00:00:00Z');
      return (
        x >= '2000-01-01' &&
        x <= '2100-12-31' &&
        Number.isFinite(+d) &&
        d.toISOString().slice(0, 10) === x
      );
    },
    { message: 'Ngày hạn nộp không hợp lệ.' },
  )
  .optional();
const entriesInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('chat'), body: z.string().trim().min(1).max(2000) }).strict(),
  z
    .object({
      kind: z.literal('material'),
      title,
      body: z.string().trim().max(2000).default(''),
      link: maybeLink,
    })
    .strict(),
  z
    .object({
      kind: z.literal('assignment'),
      title,
      body: z.string().trim().min(2).max(2000),
      link: maybeLink,
      due: dueInput,
    })
    .strict(),
]);

type Listener = { u: User; refresh: () => void; close: () => void };
const streams = new Map<number, Set<Listener>>();
function refresh(gid: number) {
  for (const l of streams.get(gid) || []) l.refresh();
}
function removeListener(gid: number, studentId: number) {
  for (const l of streams.get(gid) || []) if (l.u.id === studentId) l.close();
}
async function reviewer(u: User, cx?: PoolConnection) {
  const m = await one<{ scope: string }>(
    "SELECT COALESCE(p.scope,'super') scope FROM users a LEFT JOIN privacy_admin_roles p ON p.user_id=a.UserID WHERE a.UserID=? AND a.Role='admin' AND a.IsActive=1",
    [u.id],
    cx,
  );
  if (!m || !['super', 'safety'].includes(m.scope))
    throw new HttpError(403, 'Mục này dành cho quản trị An toàn hoặc cấp cao.');
}
export const studyGroupsRouter = Router();
studyGroupsRouter.get(path, active, async (_q, r) => r.json(await listGroups(user(r))));
studyGroupsRouter.get(path + '/options', tutor, async (_q, r) =>
  r.json({ subjects: await offeredSubjects(user(r)), courses: await courseOptions(user(r)) }),
);
studyGroupsRouter.post(path, tutor, groupLimit, async (q, r) => {
  const p = z
    .object({
      title,
      description: z.string().trim().max(600).default(''),
      subjectId: id.optional(),
      courseId: id.optional(),
    })
    .strict()
    .refine((x) => !!x.subjectId !== !!x.courseId, {
      message: 'Chọn đúng một môn học hoặc khóa học.',
    })
    .parse(q.body);
  const u = user(r);
  const created = await tx(async (cx) => {
    await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [u.id], cx);
    const count = await one<{ n: number }>(
      'SELECT COUNT(*) n FROM study_groups WHERE tutor_user_id=?',
      [u.id],
      cx,
    );
    if (Number(count?.n) >= 100) throw new HttpError(409, 'Gia sư chỉ có thể tạo tối đa 100 nhóm.');
    let subjectId = p.subjectId;
    if (p.courseId) {
      const course = (await courseOptions(u, cx)).find((x) => x.id === p.courseId);
      if (!course) throw new HttpError(404, 'Không tìm thấy khóa học bạn đang mở.');
      subjectId = course.subjectId;
    } else if (!(await offeredSubjects(u, cx)).some((x) => x.id === subjectId))
      throw new HttpError(403, 'Chỉ tạo nhóm cho môn trong hồ sơ giảng dạy.');
    return write(
      'INSERT INTO study_groups(tutor_user_id,subject_id,course_id,title,description) VALUES(?,?,?,?,?)',
      [u.id, subjectId, p.courseId ?? null, p.title, p.description],
      cx,
    );
  });
  r.status(201).json({ id: created.insertId });
});
studyGroupsRouter.get(path + '/:id', active, async (q, r) =>
  r.json(await detail(user(r), id.parse(q.params.id))),
);
studyGroupsRouter.post(path + '/:id/invite', tutor, inviteLimit, async (q, r) => {
  const gid = id.parse(q.params.id),
    u = user(r);
  const p = z
    .object({ email: z.string().trim().toLowerCase().email().max(255) })
    .strict()
    .parse(q.body);
  await tx(async (cx) => {
    const g = await getGroup(u, gid, cx, true);
    requireOwner(u, g);
    const target = await one<{ id: number }>(
      "SELECT UserID id FROM users WHERE Email=? AND Role='student' AND IsActive=1",
      [p.email],
      cx,
    );
    if (!target || !(await entitled(g, target.id, cx)))
      throw new HttpError(
        404,
        'Không tìm thấy học viên đủ điều kiện. Nếu là nhóm khóa học, học viên cần hoàn tất đăng ký trước.',
      );
    const current = await one<{ state: Membership }>(
      'SELECT state FROM study_group_members WHERE group_id=? AND student_id=?',
      [gid, target.id],
      cx,
    );
    if (current?.state === 'accepted' || current?.state === 'invited') return;
    const count = await one<{ n: number }>(
      "SELECT COUNT(*) n FROM study_group_members WHERE group_id=? AND state IN ('accepted','invited')",
      [gid],
      cx,
    );
    if (Number(count?.n) >= 100)
      throw new HttpError(409, 'Nhóm đã đạt tối đa 100 lời mời và thành viên.');
    await write(
      "INSERT INTO study_group_members(group_id,student_id,state) VALUES(?,?,'invited') ON DUPLICATE KEY UPDATE state='invited'",
      [gid, target.id],
      cx,
    );
    await write(
      "INSERT INTO notifications(UserID,Body,Kind,Ref) VALUES(?,?,'group_invite',?)",
      [
        target.id,
        ('Bạn có lời mời vào nhóm “' + g.title + '”. Mở Nhóm học để trả lời.').slice(0, 250),
        gid,
      ],
      cx,
    );
  });
  refresh(gid);
  r.status(201).json({ ok: true });
});
studyGroupsRouter.post(path + '/:id/invitation', student, inviteLimit, async (q, r) => {
  const gid = id.parse(q.params.id),
    u = user(r);
  const p = z.object({ accepted: z.boolean() }).strict().parse(q.body);
  await tx(async (cx) => {
    const g = await getGroup(u, gid, cx, true);
    if (
      !g.ownerActive ||
      g.memberState !== 'invited' ||
      (p.accepted && !(await entitled(g, u.id, cx)))
    )
      throw notFound();
    await write(
      'UPDATE study_group_members SET state=? WHERE group_id=? AND student_id=?',
      [p.accepted ? 'accepted' : 'declined', gid, u.id],
      cx,
    );
  });
  refresh(gid);
  r.json({ ok: true });
});
studyGroupsRouter.delete(path + '/:id/members/:memberId', tutor, inviteLimit, async (q, r) => {
  const gid = id.parse(q.params.id),
    memberId = id.parse(q.params.memberId),
    u = user(r);
  await tx(async (cx) => {
    const g = await getGroup(u, gid, cx, true);
    requireOwner(u, g);
    const result = await write(
      "UPDATE study_group_members SET state='removed' WHERE group_id=? AND student_id=? AND state IN ('invited','accepted')",
      [gid, memberId],
      cx,
    );
    if (!result.affectedRows)
      throw new HttpError(404, 'Không tìm thấy thành viên hoặc lời mời đang hoạt động.');
  });
  removeListener(gid, memberId);
  refresh(gid);
  r.json({ ok: true });
});
studyGroupsRouter.post(path + '/:id/entries', active, messageLimit, async (q, r) => {
  const gid = id.parse(q.params.id),
    p = entriesInput.parse(q.body),
    u = user(r);
  if (p.kind === 'material' && !p.link) throw new HttpError(400, 'Tài liệu cần liên kết HTTPS.');
  const post = await tx(async (cx) => {
    const g = await getGroup(u, gid, cx, true);
    await allowed(u, g, cx);
    if (p.kind !== 'chat') requireOwner(u, g);
    return write(
      'INSERT INTO study_group_entries(group_id,author_id,kind,title,body,link,due) VALUES(?,?,?,?,?,?,?)',
      [
        gid,
        u.id,
        p.kind,
        p.kind === 'chat' ? '' : p.title,
        p.body,
        p.kind === 'chat' ? null : p.link || null,
        p.kind === 'assignment' ? (p.due ?? null) : null,
      ],
      cx,
    );
  });
  refresh(gid);
  r.status(201).json({ id: post.insertId });
});
studyGroupsRouter.post(path + '/:id/entries/:entryId/recall', active, recallLimit, async (q, r) => {
  const gid = id.parse(q.params.id),
    entryId = id.parse(q.params.entryId),
    u = user(r);
  const changed = await tx(async (cx) => {
    const g = await getGroup(u, gid, cx, true);
    await allowed(u, g, cx);
    const existing = await one<{ recalled: number }>(
      "SELECT recalled_at IS NOT NULL recalled FROM study_group_entries WHERE group_id=? AND id=? AND author_id=? AND kind='chat' AND hidden=0 FOR UPDATE",
      [gid, entryId, u.id],
      cx,
    );
    if (!existing) throw new HttpError(404, 'Không tìm thấy tin nhắn bạn đã gửi.');
    if (existing.recalled) return false;
    const reported = await one(
      'SELECT id FROM study_group_reports WHERE entry_id=? LIMIT 1 FOR UPDATE',
      [entryId],
      cx,
    );
    await write(
      `UPDATE study_group_entries SET recalled_at=UTC_TIMESTAMP(3)${reported ? '' : ",body=''"} WHERE group_id=? AND id=?`,
      [gid, entryId],
      cx,
    );
    return true;
  });
  if (changed) refresh(gid);
  r.json({ ok: true });
});
studyGroupsRouter.get(path + '/:id/live', active, async (q, r) => {
  const gid = id.parse(q.params.id),
    u = user(r);
  await allowed(u, await getGroup(u, gid));
  const list = streams.get(gid) || new Set<Listener>();
  const ownCount = [...streams.values()].reduce(
    (sum, x) => sum + [...x].filter((l) => l.u.id === u.id).length,
    0,
  );
  if (ownCount >= 6 || list.size >= 200)
    throw new HttpError(429, 'Đã mở quá nhiều kết nối thời gian thực.');
  r.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'private, no-store, no-transform',
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive',
  });
  r.flushHeaders();
  let closed = false,
    busy = false,
    queued = false;
  const close = () => {
    if (!closed) r.end();
  };
  const refresh = () => {
    queued = true;
    if (busy || closed) return;
    busy = true;
    void (async () => {
      try {
        while (queued && !closed) {
          queued = false;
          const current = await readUser(q);
          if (!current) throw notFound();
          await allowed(current, await getGroup(current, gid));
          // Signal only, never send private payload via push. Every read rechecks authorization.
          if (!closed) r.write('event: refresh\ndata: {}\n\n');
        }
      } catch {
        close();
      } finally {
        busy = false;
      }
    })();
  };
  const listener = { u, refresh, close };
  list.add(listener);
  streams.set(gid, list);
  const stop = trackSessionClosing(u.id, close);
  const heartbeat = setInterval(refresh, 20_000);
  heartbeat.unref();
  r.once('close', () => {
    closed = true;
    clearInterval(heartbeat);
    stop();
    list.delete(listener);
    if (!list.size) streams.delete(gid);
  });
  refresh();
});
studyGroupsRouter.post(path + '/:id/entries/:entryId/report', active, reportLimit, async (q, r) => {
  const gid = id.parse(q.params.id),
    entryId = id.parse(q.params.entryId),
    u = user(r);
  const p = z
    .object({ reason: z.enum(reasons), description: z.string().trim().min(6).max(600) })
    .strict()
    .parse(q.body);
  const result = await tx(async (cx) => {
    const g = await getGroup(u, gid, cx, true);
    await allowed(u, g, cx);
    const e = await one<{ authorId: number | null }>(
      'SELECT author_id authorId FROM study_group_entries WHERE id=? AND group_id=? AND hidden=0 AND recalled_at IS NULL FOR UPDATE',
      [entryId, gid],
      cx,
    );
    if (!e) throw new HttpError(404, 'Không tìm thấy nội dung cần báo cáo.');
    if (e.authorId === u.id) throw new HttpError(409, 'Không báo cáo nội dung do chính mình gửi.');
    const existing = await one<{ id: number }>(
      'SELECT id FROM study_group_reports WHERE entry_id=? AND reporter_id=?',
      [entryId, u.id],
      cx,
    );
    if (existing) return existing.id;
    const inserted = await write(
      'INSERT INTO study_group_reports(entry_id,reporter_id,reason,description) VALUES(?,?,?,?)',
      [entryId, u.id, p.reason, p.description],
      cx,
    );
    return inserted.insertId;
  });
  r.status(201).json({ id: result });
});
studyGroupsRouter.get(adminPath, admin, async (_q, r) => {
  const u = user(r);
  await reviewer(u);
  r.json(
    await rows(`SELECT x.id,x.reason,x.description,x.status,x.decision_note decisionNote,x.created_at createdAt,x.closed_at closedAt,
  e.id entryId,e.kind,e.title,e.body,e.link,e.due,e.hidden,g.title groupTitle,
  COALESCE(a.FullName,'Tài khoản đã rời hệ thống') author,p.FullName reporter
  FROM study_group_reports x JOIN study_group_entries e ON e.id=x.entry_id JOIN study_groups g ON g.id=e.group_id
  LEFT JOIN users a ON a.UserID=e.author_id LEFT JOIN users p ON p.UserID=x.reporter_id
  ORDER BY (x.status='open') DESC,x.id DESC LIMIT 100`),
  );
});
studyGroupsRouter.patch(adminPath + '/:id', admin, async (q, r) => {
  const u = user(r);
  await reviewer(u);
  const caseId = id.parse(q.params.id);
  const p = z
    .object({
      decision: z.enum(['hide', 'dismiss']),
      note: z.string().trim().min(6).max(400),
      confirm: z.literal(true),
    })
    .strict()
    .parse(q.body);
  const gid = await tx(async (cx) => {
    const info = await one<{ groupId: number }>(
      'SELECT e.group_id groupId FROM study_group_reports x JOIN study_group_entries e ON e.id=x.entry_id WHERE x.id=?',
      [caseId],
      cx,
    );
    if (
      !info ||
      !(await one('SELECT id FROM study_groups WHERE id=? FOR UPDATE', [info.groupId], cx))
    )
      throw new HttpError(404, 'Không tìm thấy báo cáo.');
    await reviewer(u, cx);
    const item = await one<{ entryId: number; status: CaseStatus }>(
      'SELECT entry_id entryId,status FROM study_group_reports WHERE id=? FOR UPDATE',
      [caseId],
      cx,
    );
    if (!item) throw new HttpError(404, 'Không tìm thấy báo cáo.');
    if (item.status !== 'open') throw new HttpError(409, 'Báo cáo đã được xử lý.');
    if (p.decision === 'hide')
      await write('UPDATE study_group_entries SET hidden=1 WHERE id=?', [item.entryId], cx);
    await write(
      'UPDATE study_group_reports SET status=?,decision_note=?,closed_at=NOW() WHERE id=?',
      [p.decision === 'hide' ? 'resolved' : 'dismissed', p.note, caseId],
      cx,
    );
    await audit(cx, u.id, 'study.group.' + p.decision, 'study-group-report', caseId, p.note);
    return info.groupId;
  });
  refresh(gid);
  r.json({ ok: true });
});
