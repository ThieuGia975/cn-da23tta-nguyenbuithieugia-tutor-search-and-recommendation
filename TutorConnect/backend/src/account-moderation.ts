import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { PoolConnection } from 'mysql2/promise';
import { gate, verifyPassword } from './auth.js';
import { clean, idSchema } from './catalog.js';
import { db, one, rows, tx, write } from './db.js';
import { audit } from './audit.js';
import { notify } from './bookings.js';
import { HttpError, type User } from './domain.js';

const tableOptions = 'CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci';
const reasons = [
  'harassment',
  'spam',
  'off_platform',
  'fraud',
  'fake_credentials',
  'other',
] as const;
const penalty = ['none', 'warn', 'suspend', 'ban'] as const;
const statuses = ['pending', 'reviewing', 'resolved', 'dismissed'] as const;
type Scope = 'direct' | 'booking' | 'profile';
type Target = { scope: Scope; threadId: number; subjectId: number };
type ReportRow = { id: number; subjectId: number; status: string };
const parseReport = z.object({
  reason: z.enum(reasons),
  detail: clean(1000).refine((s) => s.length >= 10),
  messageId: idSchema.optional(),
});
const pauseMessage = 'Tài khoản này đã bị khóa theo quyết định kiểm duyệt.';
const iso = (epoch: unknown) =>
  epoch == null ? null : new Date(Number(epoch) * 1000).toISOString();
const uid = (r: Response) => r.locals.user as User;
const moderationAccess = gate('admin');
const reportAccess = gate('student', 'tutor');
export const reportLimit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 24,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Bạn đã gửi nhiều báo cáo. Hãy thử lại sau.' },
});
const appealLimit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 15,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Bạn đã thử quá nhiều lần. Hãy thử lại sau.' },
});
const missing = 'Không tìm thấy báo cáo hợp lệ.';
const userRow = (id: number, cx: PoolConnection) =>
  one('SELECT Role role,IsActive active FROM users WHERE UserID=? FOR UPDATE', [id], cx);

async function addColumn(table: string, col: string, definition: string) {
  const found = await one(
    'SELECT 1 FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?',
    [table, col],
  );
  if (!found) {
    try {
      await db.query(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition}`);
    } catch (e: any) {
      if (e?.code !== 'ER_DUP_FIELDNAME') throw e;
    }
  }
}

// Existing v3.9.2 volumes already contain trust_user_reports. Upgrade in place; legacy rows are retained.
export async function ensureAccountModeration() {
  const enumFields = await rows<{ name: string; t: string }>(
    "SELECT COLUMN_NAME name,COLUMN_TYPE t FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='trust_user_reports' AND COLUMN_NAME IN ('Scope','Reason','Status')",
  );
  const has = (column: string, value: string) =>
    enumFields.some((x) => x.name === column && x.t.includes("'" + value + "'"));
  // Append values so that existing enum ordinals also remain unchanged.
  if (!has('Scope', 'profile'))
    await db.query(
      "ALTER TABLE trust_user_reports MODIFY Scope ENUM('direct','booking','profile') NOT NULL",
    );
  if (!has('Reason', 'fake_credentials'))
    await db.query(
      "ALTER TABLE trust_user_reports MODIFY Reason ENUM('harassment','spam','off_platform','fraud','other','fake_credentials') NOT NULL",
    );
  if (!has('Status', 'reviewing'))
    await db.query(
      "ALTER TABLE trust_user_reports MODIFY Status ENUM('pending','resolved','dismissed','reviewing') NOT NULL DEFAULT 'pending'",
    );
  await addColumn('users', 'SessionVersion', 'INT UNSIGNED NOT NULL DEFAULT 0');
  await addColumn('trust_user_reports', 'MessageID', 'INT NULL');
  await db.query(`CREATE TABLE IF NOT EXISTS trust_decisions (
  ReportID INT PRIMARY KEY, UserID INT NOT NULL, Action ENUM('warn','suspend','ban') NOT NULL,
  PublicReason VARCHAR(220) NOT NULL, EndsAt TIMESTAMP NULL DEFAULT NULL, LiftedAt TIMESTAMP NULL DEFAULT NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_trust_decision_user (UserID,LiftedAt,Action), INDEX idx_trust_expiry (Action,LiftedAt,EndsAt),
  FOREIGN KEY(ReportID) REFERENCES trust_user_reports(ReportID) ON DELETE CASCADE,
  FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE
 ) ${tableOptions}`);
  // Sanctions are referenced independently of the original report: deletion of a reporter MUST NOT affect a locked user.
  await db.query(`CREATE TABLE IF NOT EXISTS trust_account_locks (
   UserID INT PRIMARY KEY, ReportID INT NOT NULL, EndsAt TIMESTAMP NULL DEFAULT NULL,
   PublicReason VARCHAR(220) NOT NULL, CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
   INDEX idx_account_lock_due (EndsAt), FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE
 ) ${tableOptions}`);
  await db.query(`CREATE TABLE IF NOT EXISTS trust_appeals (
   AppealID INT AUTO_INCREMENT PRIMARY KEY, ReportID INT NOT NULL UNIQUE, UserID INT NOT NULL,
   Body VARCHAR(1000) NOT NULL, Status ENUM('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
   Note VARCHAR(500) NOT NULL DEFAULT '', CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
   ReviewedAt TIMESTAMP NULL DEFAULT NULL, ReviewedBy INT NULL,
   INDEX idx_trust_appeals_status (Status,AppealID),
   FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE,
   FOREIGN KEY(ReviewedBy) REFERENCES users(UserID) ON DELETE SET NULL
 ) ${tableOptions}`);
}
export async function submitAccountReport(
  u: User,
  raw: unknown,
  target: (cx: PoolConnection) => Promise<Target>,
) {
  const p = parseReport.parse(raw);
  return tx(async (cx) => {
    if (!(await userRow(u.id, cx))?.active) throw new HttpError(401, 'Vui lòng đăng nhập.');
    const t = await target(cx);
    if (t.subjectId === u.id)
      throw new HttpError(400, 'Không thể báo cáo tài khoản của chính bạn.');
    if (t.scope === 'profile' && p.messageId)
      throw new HttpError(400, 'Báo cáo hồ sơ không có mã tin nhắn.');
    if (p.messageId) {
      const sql =
        t.scope === 'direct'
          ? 'SELECT 1 FROM direct_messages WHERE ConvID=? AND MsgID=? AND SenderID=? AND RecalledAt IS NULL FOR UPDATE'
          : 'SELECT 1 FROM booking_messages WHERE RequestID=? AND MessageID=? AND SenderID=? AND RecalledAt IS NULL FOR UPDATE';
      if (!(await one(sql, [t.threadId, p.messageId, t.subjectId], cx)))
        throw new HttpError(404, 'Không tìm thấy tin nhắn của người được báo cáo.');
    }
    if (
      await one(
        "SELECT 1 FROM trust_user_reports WHERE ReporterID=? AND Scope=? AND ThreadID=? AND MessageID <=> ? AND Status IN ('pending','reviewing')",
        [u.id, t.scope, t.threadId, p.messageId ?? null],
        cx,
      )
    )
      throw new HttpError(409, 'Báo cáo này đang được xử lý.');
    if (
      Number(
        (
          await one(
            'SELECT COUNT(*) n FROM trust_user_reports WHERE ReporterID=? AND CreatedAt>=NOW()-INTERVAL 1 DAY',
            [u.id],
            cx,
          )
        )?.n || 0,
      ) >= 5
    )
      throw new HttpError(429, 'Mỗi tài khoản gửi tối đa 5 báo cáo trong 24 giờ.');
    const { insertId } = await write(
      'INSERT INTO trust_user_reports (Scope,ThreadID,ReporterID,SubjectID,Reason,Detail,MessageID) VALUES (?,?,?,?,?,?,?)',
      [t.scope, t.threadId, u.id, t.subjectId, p.reason, p.detail, p.messageId ?? null],
      cx,
    );
    return { id: insertId, status: 'pending' };
  });
}
async function queue(q: Request) {
  const status = z
    .enum(statuses)
    .optional()
    .parse(q.query.status || undefined);
  const focus = idSchema.optional().parse(q.query.report || undefined);
  const filters: string[] = [],
    args: (string | number)[] = [];
  if (status) {
    filters.push('r.Status=?');
    args.push(status);
  }
  if (focus) {
    filters.push('r.ReportID=?');
    args.push(focus);
  }
  const out = await rows(
    `SELECT r.ReportID id,r.Scope scope,r.ThreadID threadId,r.ReporterID reporterId,reporter.FullName reporterName,r.SubjectID subjectId,subject.FullName subjectName,r.Reason reason,r.Detail detail,r.Status status,r.Note note,UNIX_TIMESTAMP(r.CreatedAt) createdAt,UNIX_TIMESTAMP(r.ReviewedAt) reviewedAt,
 r.MessageID messageId,COALESCE(dm.Body,bm.Body) evidence,UNIX_TIMESTAMP(COALESCE(dm.CreatedAt,bm.CreatedAt)) evidenceAt,
 d.Action action,UNIX_TIMESTAMP(d.EndsAt) actionUntil,
 CASE WHEN subject.IsActive=1 THEN 'active' WHEN s.EndsAt IS NULL THEN 'locked' ELSE 'suspended' END accountState
 FROM trust_user_reports r JOIN users reporter ON reporter.UserID=r.ReporterID JOIN users subject ON subject.UserID=r.SubjectID
 LEFT JOIN direct_messages dm ON r.Scope='direct' AND r.MessageID=dm.MsgID AND r.ThreadID=dm.ConvID AND r.SubjectID=dm.SenderID
 LEFT JOIN booking_messages bm ON r.Scope='booking' AND r.MessageID=bm.MessageID AND r.ThreadID=bm.RequestID AND r.SubjectID=bm.SenderID
 LEFT JOIN trust_decisions d ON d.ReportID=r.ReportID
 LEFT JOIN trust_account_locks s ON s.UserID=r.SubjectID
 ${filters.length ? 'WHERE ' + filters.join(' AND ') : ''} ORDER BY (r.Status IN ('pending','reviewing')) DESC,r.ReportID DESC LIMIT 150`,
    args,
  );
  return out.map((x) => ({
    ...x,
    createdAt: iso(x.createdAt),
    reviewedAt: iso(x.reviewedAt),
    evidenceAt: iso(x.evidenceAt),
    actionUntil: iso(x.actionUntil),
  }));
}
const activeLockSql =
  'SELECT ReportID reportId,PublicReason reason,UNIX_TIMESTAMP(EndsAt) ends,UNIX_TIMESTAMP(CreatedAt) created FROM trust_account_locks WHERE UserID=?';
export async function closeAccountLock(userId: number, reportId: number, cx: PoolConnection) {
  const result = await write(
    'DELETE FROM trust_account_locks WHERE UserID=? AND ReportID=?',
    [userId, reportId],
    cx,
  );
  if (!result.affectedRows) return false;
  await write(
    'UPDATE trust_decisions SET LiftedAt=CURRENT_TIMESTAMP WHERE ReportID=? AND UserID=?',
    [reportId, userId],
    cx,
  );
  await write(
    'UPDATE users SET IsActive=1,SessionVersion=SessionVersion+1 WHERE UserID=?',
    [userId],
    cx,
  );
  return true;
}
export async function expireAccountLock(userId: number) {
  if (
    !(await one('SELECT 1 FROM trust_account_locks WHERE UserID=? AND EndsAt<=CURRENT_TIMESTAMP', [
      userId,
    ]))
  )
    return false;
  return tx(async (cx) => {
    await userRow(userId, cx);
    const due = await one(
      'SELECT ReportID id FROM trust_account_locks WHERE UserID=? AND EndsAt<=CURRENT_TIMESTAMP FOR UPDATE',
      [userId],
      cx,
    );
    if (!due) return false;
    const lifted = await closeAccountLock(userId, due.id, cx);
    if (lifted)
      await notify(cx, userId, null, 'Thời hạn khóa tài khoản đã kết thúc.', 'moderation');
    return lifted;
  });
}
export function startLockExpiry() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      for (const r of await rows(
        'SELECT UserID id FROM trust_account_locks WHERE EndsAt<=CURRENT_TIMESTAMP ORDER BY EndsAt LIMIT 100',
      ))
        await expireAccountLock(r.id);
    } catch (e: any) {
      console.error(JSON.stringify({ event: 'trust.expiry.failed', code: e?.code || 'error' }));
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void run(), 15_000);
  timer.unref();
  void run();
}
export async function accountDiscipline(id: number) {
  const r = await one(activeLockSql, [id]);
  if (!r) return null;
  const appeal = await one(
    'SELECT Status status,Note note FROM trust_appeals WHERE ReportID=? AND UserID=?',
    [r.reportId, id],
  );
  return {
    reportId: r.reportId,
    reason: r.reason,
    until: iso(r.ends),
    appealStatus: appeal?.status ?? null,
    appealResolution: appeal?.note ?? null,
  };
}

const liveSessions = new Map<number, Set<() => void>>();
export function trackSessionClosing(id: number, stop: () => void) {
  let s = liveSessions.get(id);
  if (!s) {
    s = new Set();
    liveSessions.set(id, s);
  }
  s.add(stop);
  return () => {
    s.delete(stop);
    if (!s.size && liveSessions.get(id) === s) liveSessions.delete(id);
  };
}
export function disconnectAccount(id: number) {
  for (const stop of liveSessions.get(id) || []) {
    try {
      stop();
    } catch {
      /* closing */
    }
  }
}

async function decide(admin: User, id: number, raw: unknown) {
  const p = z
    .object({
      status: z.enum(['reviewing', 'resolved', 'dismissed']),
      note: clean(500).refine((s) => s.length >= 5),
      action: z.enum(penalty).default('none'),
      days: z
        .union([z.literal(1), z.literal(3), z.literal(7), z.literal(14), z.literal(30)])
        .optional(),
      publicReason: clean(220).optional(),
    })
    .parse(raw);
  if (
    p.action !== 'none' &&
    (p.status !== 'resolved' ||
      !p.publicReason ||
      p.publicReason.length < 10 ||
      (p.action === 'suspend' && !p.days))
  )
    throw new HttpError(
      400,
      'Cần chọn thời hạn (nếu khóa tạm) và nhập lý do gửi cho người dùng (tối thiểu 10 ký tự).',
    );
  const blocked = await tx(async (cx) => {
    const report = await one<ReportRow>(
      'SELECT ReportID id,SubjectID subjectId,Status status FROM trust_user_reports WHERE ReportID=? FOR UPDATE',
      [id],
      cx,
    );
    if (!report) throw new HttpError(404, missing);
    if (
      !['pending', 'reviewing'].includes(report.status) ||
      (p.status === 'reviewing' && report.status === 'reviewing')
    )
      throw new HttpError(409, 'Trạng thái báo cáo đã thay đổi. Hãy tải lại.');
    if (p.action !== 'none') {
      const target = await userRow(report.subjectId, cx);
      if (!target || target.role === 'admin' || admin.id === report.subjectId)
        throw new HttpError(403, 'Không thể xử lý tài khoản quản trị ở mục này.');
      if (!target.active)
        throw new HttpError(409, 'Tài khoản đã bị khóa. Không áp dụng chồng quyết định.');
      const reason = p.publicReason!;
      const ends = p.action === 'suspend' ? 'TIMESTAMPADD(DAY,?,CURRENT_TIMESTAMP)' : 'NULL';
      await write(
        `INSERT INTO trust_decisions (ReportID,UserID,Action,PublicReason,EndsAt) VALUES (?,?,?,?,${ends})`,
        [id, report.subjectId, p.action, reason, ...(p.action === 'suspend' ? [p.days] : [])],
        cx,
      );
      if (p.action === 'warn')
        await notify(cx, report.subjectId, null, 'Cảnh cáo #' + id + ': ' + reason, 'moderation');
      else {
        await write(
          'INSERT INTO trust_account_locks (UserID,ReportID,PublicReason,EndsAt) SELECT UserID,ReportID,PublicReason,EndsAt FROM trust_decisions WHERE ReportID=?',
          [id],
          cx,
        );
        await write(
          'UPDATE users SET IsActive=0,SessionVersion=SessionVersion+1 WHERE UserID=?',
          [report.subjectId],
          cx,
        );
      }
    }
    await write(
      'UPDATE trust_user_reports SET Status=?,Note=?,ReviewedBy=?,ReviewedAt=CURRENT_TIMESTAMP WHERE ReportID=?',
      [p.status, p.note, admin.id, id],
      cx,
    );
    await audit(
      cx,
      admin.id,
      'trust.' + (p.action === 'none' ? p.status : p.action),
      'trust-report',
      id,
      p.note,
    );
    return p.action === 'suspend' || p.action === 'ban' ? report.subjectId : null;
  });
  if (blocked) disconnectAccount(blocked);
  return { ok: true };
}
async function newAppeal(raw: unknown) {
  const p = z
    .object({
      email: z
        .string()
        .trim()
        .email()
        .max(255)
        .transform((s) => s.toLowerCase()),
      password: z.string().min(1).max(128),
      reportId: idSchema,
      text: clean(1000).refine((s) => s.length >= 10),
    })
    .parse(raw);
  const u = await one('SELECT UserID id,PasswordHash encoded FROM users WHERE Email=?', [p.email]);
  if (!u || !(await verifyPassword(p.password, u.encoded)))
    throw new HttpError(401, 'Email hoặc mật khẩu không đúng.');
  return tx(async (cx) => {
    await userRow(u.id, cx);
    const s = await one(activeLockSql, [u.id], cx);
    if (
      !s ||
      s.reportId !== p.reportId ||
      Number(s.created) < Date.now() / 1000 - 30 * 86400 ||
      (s.ends !== null && Number(s.ends) <= Date.now() / 1000)
    )
      throw new HttpError(
        404,
        'Không có quyết định còn hiệu lực để khiếu nại trong thời hạn 30 ngày.',
      );
    if (await one('SELECT 1 FROM trust_appeals WHERE ReportID=?', [p.reportId], cx))
      throw new HttpError(409, 'Quyết định này đã có khiếu nại.');
    const { insertId } = await write(
      'INSERT INTO trust_appeals (ReportID,UserID,Body) VALUES (?,?,?)',
      [p.reportId, u.id, p.text],
      cx,
    );
    return { id: insertId, status: 'pending' };
  });
}
async function appeals() {
  const records =
    await rows(`SELECT a.AppealID id,a.ReportID reportId,u.FullName subjectName,COALESCE(s.PublicReason,d.PublicReason,'') reason,
 a.Body text,a.Status status,a.Note resolution,UNIX_TIMESTAMP(a.CreatedAt) createdAt FROM trust_appeals a
 JOIN users u ON u.UserID=a.UserID LEFT JOIN trust_account_locks s ON s.UserID=a.UserID AND s.ReportID=a.ReportID
 LEFT JOIN trust_decisions d ON d.ReportID=a.ReportID
 ORDER BY (a.Status='pending') DESC,a.AppealID DESC LIMIT 150`);
  return records.map((x) => ({ ...x, createdAt: iso(x.createdAt) }));
}
async function decideAppeal(admin: User, id: number, raw: unknown) {
  const p = z
    .object({
      status: z.enum(['accepted', 'rejected']),
      note: clean(500).refine((s) => s.length >= 10),
    })
    .parse(raw);
  await tx(async (cx) => {
    const a = await one(
      'SELECT ReportID reportId,UserID userId,Status status FROM trust_appeals WHERE AppealID=? FOR UPDATE',
      [id],
      cx,
    );
    if (!a || a.status !== 'pending') throw new HttpError(409, 'Khiếu nại không còn chờ xử lý.');
    await userRow(a.userId, cx);
    const lifted = p.status === 'accepted' && (await closeAccountLock(a.userId, a.reportId, cx));
    await write(
      'UPDATE trust_appeals SET Status=?,Note=?,ReviewedAt=CURRENT_TIMESTAMP,ReviewedBy=? WHERE AppealID=?',
      [p.status, p.note, admin.id, id],
      cx,
    );
    if (lifted)
      await notify(
        cx,
        a.userId,
        null,
        'Đã chấp nhận khiếu nại #' + id + ': ' + p.note.slice(0, 210),
        'moderation',
      );
    await audit(cx, admin.id, 'trust.appeal.' + p.status, 'trust-appeal', id, p.note);
  });
  return { ok: true };
}

export const accountModerationRouter = Router();
accountModerationRouter.post('/tutors/:id/report', reportAccess, reportLimit, async (q, r) => {
  const id = idSchema.parse(q.params.id);
  const report = await submitAccountReport(uid(r), q.body, async (cx) => {
    const x = await one(
      "SELECT t.UserID id FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",
      [id],
      cx,
    );
    if (!x) throw new HttpError(404, 'Không tìm thấy hồ sơ gia sư đang hiển thị.');
    return { scope: 'profile', threadId: id, subjectId: x.id };
  });
  r.status(201).json(report);
});
accountModerationRouter.get('/admin/trust/summary', moderationAccess, async (_q, r) => {
  const s = await one(
    "SELECT (SELECT COUNT(*) FROM trust_user_reports WHERE Status IN ('pending','reviewing')) as openCount,(SELECT COUNT(*) FROM trust_appeals WHERE Status='pending') appeals",
  );
  r.json({ open: Number(s?.openCount || 0), appeals: Number(s?.appeals || 0) });
});
accountModerationRouter.get('/admin/trust', moderationAccess, async (q, r) => {
  r.json(await queue(q));
});
accountModerationRouter.get('/admin/trust/appeals', moderationAccess, async (_q, r) => {
  r.json(await appeals());
});
accountModerationRouter.patch('/admin/trust/appeals/:id', moderationAccess, async (q, r) => {
  r.json(await decideAppeal(uid(r), idSchema.parse(q.params.id), q.body));
});
accountModerationRouter.patch('/admin/trust/:id', moderationAccess, async (q, r) => {
  r.json(await decide(uid(r), idSchema.parse(q.params.id), q.body));
});
accountModerationRouter.post('/trust/appeals', appealLimit, async (q, r) => {
  r.status(201).json(await newAppeal(q.body));
});
export { pauseMessage };
