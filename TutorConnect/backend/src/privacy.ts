import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { PoolConnection } from 'mysql2/promise';
import { db, one, rows, tx, write } from './db.js';
import { gate, readUser, passwordHash } from './auth.js';
import { HttpError, type User } from './domain.js';
import { audit } from './audit.js';
import { deletePrivate, putPrivate, validatePrivateStore } from './private-objects.js';
export const POLICY_VERSION = '2026-12-15';
const keepDays = Number(process.env.EVIDENCE_REVIEW_RETENTION_DAYS || 30);
export const evidenceDays =
  Number.isInteger(keepDays) && keepDays >= 1 && keepDays <= 90 ? keepDays : 30;
const ct = 'ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci';
const staffScopes = ['vetting', 'safety', 'finance', 'privacy'] as const;
type Scope = 'super' | (typeof staffScopes)[number];
const positive = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const nickname = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[\p{L}\p{M}\p{N} ._-]+$/u);
const uid = (r: { locals: Record<string, any> }) => (r.locals.user as User).id;
const cols: Record<string, string> = {
  ObjectKey: 'CHAR(36) NULL',
  ByteCount: 'INT NOT NULL DEFAULT 0',
  PurgeAt: 'DATETIME NULL',
  PurgedAt: 'DATETIME NULL',
};
export async function ensurePrivacy() {
  await validatePrivateStore();
  for (const [col, type] of Object.entries(cols)) {
    if (
      !(await one(
        'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?',
        ['tutor_documents', col],
      ))
    ) {
      try {
        await db.query('ALTER TABLE tutor_documents ADD COLUMN ' + col + ' ' + type);
      } catch (e: any) {
        if (e.code !== 'ER_DUP_FIELDNAME') throw e;
      }
    }
  }
  for (const q of [
    `CREATE TABLE IF NOT EXISTS family_children (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,guardian_id INT NOT NULL,nickname VARCHAR(40) NOT NULL,grade_label VARCHAR(40) NOT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,withdrawn_at DATETIME NULL,CONSTRAINT fk_family_guardian FOREIGN KEY (guardian_id) REFERENCES users(UserID) ON DELETE CASCADE, INDEX idx_guardian(guardian_id,id)) ${ct}`,
    `CREATE TABLE IF NOT EXISTS family_consents (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,child_id BIGINT UNSIGNED NOT NULL,actor_id INT NOT NULL,purpose VARCHAR(60) NOT NULL,version VARCHAR(20) NOT NULL,action ENUM('grant','withdraw') NOT NULL,recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT fk_consent_child FOREIGN KEY (child_id) REFERENCES family_children(id) ON DELETE CASCADE) ${ct}`,
    `CREATE TABLE IF NOT EXISTS booking_children (request_id INT PRIMARY KEY,child_id BIGINT UNSIGNED NOT NULL,CONSTRAINT fk_child_booking FOREIGN KEY(request_id) REFERENCES tutor_requests(RequestID) ON DELETE CASCADE,CONSTRAINT fk_booking_child FOREIGN KEY(child_id) REFERENCES family_children(id) ON DELETE CASCADE, INDEX idx_child_bookings(child_id,request_id)) ${ct}`,
    `CREATE TABLE IF NOT EXISTS privacy_requests (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id INT NOT NULL,kind ENUM('account','child','evidence') NOT NULL, child_id BIGINT UNSIGNED NULL,status ENUM('open','reviewing','completed','partially_completed','rejected') NOT NULL DEFAULT 'open',opened_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,acknowledged_at DATETIME NULL,closed_at DATETIME NULL,note VARCHAR(500) NULL,INDEX idx_request_owner(user_id,id),INDEX idx_request_status(status,id)) ${ct}`,
    `CREATE TABLE IF NOT EXISTS privacy_admin_roles (user_id INT PRIMARY KEY,scope ENUM('super','vetting','safety','finance','privacy') NOT NULL,CONSTRAINT fk_privacy_admin FOREIGN KEY(user_id) REFERENCES users(UserID) ON DELETE CASCADE) ${ct}`,
    `CREATE TABLE IF NOT EXISTS private_object_cleanup (kind ENUM('evidence','attachment','learning') NOT NULL,object_key CHAR(36) NOT NULL,PRIMARY KEY(kind,object_key)) ${ct}`,
  ])
    await db.query(q);
  const cleanupKind = await one(
    "SELECT COLUMN_TYPE t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='private_object_cleanup' AND COLUMN_NAME='kind'",
  );
  if (!String(cleanupKind?.t || '').includes("'learning'"))
    await db.query(
      "ALTER TABLE private_object_cleanup MODIFY kind ENUM('evidence','attachment','learning') NOT NULL",
    );
}
export async function lockChild(guardian: number, child: number, cx: PoolConnection) {
  const x = await one(
    'SELECT id FROM family_children WHERE id=? AND guardian_id=? AND withdrawn_at IS NULL FOR UPDATE',
    [child, guardian],
    cx,
  );
  if (!x) throw new HttpError(404, 'Không tìm thấy hồ sơ con đang hoạt động.');
}
export async function queuePrivateDelete(
  cx: PoolConnection,
  kind: 'evidence' | 'attachment' | 'learning',
  key: string | null,
) {
  if (key)
    await write(
      'INSERT IGNORE INTO private_object_cleanup(kind,object_key) VALUES(?,?)',
      [kind, key],
      cx,
    );
}
// Keep non-image vetting outcomes only; empty previous payload and remove old image identifiers.
export async function purgeDocument(cx: PoolConnection, id: number) {
  const d = await one(
    'SELECT ObjectKey objectKey FROM tutor_documents WHERE DocID=? FOR UPDATE',
    [id],
    cx,
  );
  if (!d) return;
  await queuePrivateDelete(cx, 'evidence', d.objectKey);
  await write(
    "UPDATE tutor_documents SET Payload=X'',ObjectKey=NULL,ByteCount=0,Sha256=REPEAT('0',64),Title='Minh chứng đã xóa ảnh',Issuer='',IssuedYear=NULL,AdminNote=NULL,PurgedAt=NOW() WHERE DocID=?",
    [id],
    cx,
  );
}
export async function runPrivacyMaintenance() {
  const expired = await rows(
    'SELECT DocID id FROM tutor_documents WHERE PurgedAt IS NULL AND PurgeAt<=NOW() LIMIT 100',
  );
  for (const item of expired)
    await tx(async (cx) => {
      if (
        await one(
          'SELECT 1 FROM tutor_documents WHERE DocID=? AND PurgedAt IS NULL AND PurgeAt<=NOW() FOR UPDATE',
          [item.id],
          cx,
        )
      )
        await purgeDocument(cx, item.id);
    });
  const queued = await rows<{ kind: 'evidence' | 'attachment' | 'learning'; object_key: string }>(
    'SELECT kind,object_key FROM private_object_cleanup LIMIT 100',
  );
  for (const item of queued) {
    await deletePrivate(item.kind, item.object_key);
    await write('DELETE FROM private_object_cleanup WHERE kind=? AND object_key=?', [
      item.kind,
      item.object_key,
    ]);
  }
}
export async function migrateLegacyImages() {
  await write(
    'UPDATE tutor_documents SET PurgeAt=DATE_ADD(COALESCE(ReviewedAt,CreatedAt),INTERVAL ? DAY) WHERE PurgedAt IS NULL AND PurgeAt IS NULL',
    [evidenceDays],
  );
  await runPrivacyMaintenance();
  for (;;) {
    const batch = await rows(
      'SELECT DocID id,Payload payload FROM tutor_documents WHERE ObjectKey IS NULL AND PurgedAt IS NULL AND LENGTH(Payload)>0 LIMIT 30',
    );
    if (!batch.length) break;
    for (const item of batch) {
      const key = await putPrivate('evidence', item.payload);
      try {
        const change = await write(
          "UPDATE tutor_documents SET ObjectKey=?,ByteCount=LENGTH(Payload),Payload=X'' WHERE DocID=? AND ObjectKey IS NULL AND PurgedAt IS NULL",
          [key, item.id],
        );
        if (!change.affectedRows) await deletePrivate('evidence', key);
      } catch (e) {
        await deletePrivate('evidence', key);
        throw e;
      }
    }
  }
}
export function startPrivacyMaintenance() {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await runPrivacyMaintenance();
    } catch (e: any) {
      console.error(
        JSON.stringify({ event: 'privacy.maintenance.failed', code: e.code || 'error' }),
      );
    } finally {
      busy = false;
    }
  }, 60_000);
  timer.unref();
}
export async function adminScope(id: number): Promise<Scope> {
  const r = await one<{ scope: Scope }>('SELECT scope FROM privacy_admin_roles WHERE user_id=?', [
    id,
  ]);
  return r?.scope || 'super';
}
const adminRouteScope = (p: string): Scope | null => {
  if (p.startsWith('/privacy/admin/requests') || p.startsWith('/admin/privacy')) return 'privacy';
  if (
    p.startsWith('/admin/tutors') ||
    p.startsWith('/admin/documents') ||
    p.startsWith('/documents/') ||
    p.startsWith('/admin/media') ||
    /^\/admin\/courses(?:\/|$)/.test(p)
  )
    return 'vetting';
  if (
    /^\/admin\/(?:reports|reviews|trust|account-reports|disputes|study-groups)(?:\/|$)/.test(p) ||
    p.startsWith('/ledger')
  )
    return p.startsWith('/ledger') ? 'finance' : 'safety';
  if (/^\/admin\/(?:lesson-disputes|user-reports|booking-disputes)(?:\/|$)/.test(p))
    return 'safety';
  return null;
};
export const protectAdminScopes: RequestHandler = async (q, r, next) => {
  const p = q.path.toLowerCase();
  if (
    !/^\/(?:admin(?:\/|$)|privacy\/admin\/|documents\/|ledger(?:\/|$)|dashboard\/?$)/.test(p) ||
    p === '/privacy/admin/access'
  )
    return next();
  const u = await readUser(q);
  if (u?.role === 'admin') {
    const scope = await adminScope(u.id),
      what = adminRouteScope(p);
    if (scope !== 'super' && scope !== what)
      throw new HttpError(403, 'Tài khoản quản trị chưa được cấp quyền cho mục này.');
  }
  next();
};
export const privacyRouter = Router();
const any = gate('student', 'tutor');
const student = gate('student');
const admin = gate('admin');
privacyRouter.get('/privacy/policy', (_q, r) => r.json({ version: POLICY_VERSION, evidenceDays }));
privacyRouter.get('/family/children', student, async (_q, r) =>
  r.json(
    await rows(
      'SELECT id,nickname,grade_label grade,withdrawn_at withdrawnAt FROM family_children WHERE guardian_id=? ORDER BY id',
      [uid(r)],
    ),
  ),
);
privacyRouter.post('/family/children', student, async (q, r) => {
  const p = z
      .object({
        nickname,
        grade: z.enum(['Tiểu học', 'THCS', 'THPT', 'Khác']),
        agree: z.literal(true),
        version: z.literal(POLICY_VERSION),
      })
      .parse(q.body),
    userId = uid(r);
  const id = await tx(async (cx) => {
    await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [userId], cx);
    if (
      Number(
        (await one('SELECT COUNT(*) n FROM family_children WHERE guardian_id=?', [userId], cx))?.n,
      ) >= 10
    )
      throw new HttpError(409, 'Mỗi phụ huynh có tối đa 10 hồ sơ.');
    const c = (
      await write(
        'INSERT INTO family_children(guardian_id,nickname,grade_label) VALUES(?,?,?)',
        [userId, p.nickname, p.grade],
        cx,
      )
    ).insertId;
    await write(
      "INSERT INTO family_consents(child_id,actor_id,purpose,version,action) VALUES(?,?,'private_learning',?,'grant')",
      [c, userId, POLICY_VERSION],
      cx,
    );
    return c;
  });
  r.status(201).json({ id });
});
privacyRouter.post('/family/children/:id/withdraw', student, async (q, r) => {
  const id = positive.parse(q.params.id),
    userId = uid(r);
  await tx(async (cx) => {
    const child = await one(
      'SELECT withdrawn_at stamp FROM family_children WHERE id=? AND guardian_id=? FOR UPDATE',
      [id, userId],
      cx,
    );
    if (!child) throw new HttpError(404, 'Không tìm thấy hồ sơ con.');
    if (child.stamp) return;
    await write('UPDATE family_children SET withdrawn_at=NOW() WHERE id=?', [id], cx);
    await write(
      "INSERT INTO family_consents(child_id,actor_id,purpose,version,action) VALUES(?,?,'private_learning',?,'withdraw')",
      [id, userId, POLICY_VERSION],
      cx,
    );
  });
  r.json({ ok: true });
});
privacyRouter.get('/privacy/requests', any, async (_q, r) =>
  r.json(
    await rows(
      'SELECT id,kind,child_id childId,status,opened_at openedAt,acknowledged_at acknowledgedAt,closed_at closedAt,note FROM privacy_requests WHERE user_id=? ORDER BY id DESC LIMIT 50',
      [uid(r)],
    ),
  ),
);
privacyRouter.post('/privacy/requests', any, async (q, r) => {
  const p = z
      .object({
        kind: z.enum(['account', 'child', 'evidence']),
        childId: positive.optional(),
        acknowledge: z.literal(true),
      })
      .parse(q.body),
    u = r.locals.user as User;
  if (
    (p.kind === 'child' && (!p.childId || u.role !== 'student')) ||
    (p.kind === 'evidence' && u.role !== 'tutor')
  )
    throw new HttpError(400, 'Phạm vi yêu cầu không phù hợp.');
  const result = await tx(async (cx) => {
    await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [u.id], cx);
    if (p.kind !== 'child' && p.childId)
      throw new HttpError(400, 'Không nhận mã hồ sơ con cho yêu cầu này.');
    if (
      p.kind === 'child' &&
      !(await one(
        'SELECT id FROM family_children WHERE id=? AND guardian_id=?',
        [p.childId, u.id],
        cx,
      ))
    )
      throw new HttpError(404, 'Không tìm thấy hồ sơ con.');
    const open = await one(
      "SELECT id FROM privacy_requests WHERE user_id=? AND kind=? AND COALESCE(child_id,0)=? AND status IN ('open','reviewing')",
      [u.id, p.kind, p.childId || 0],
      cx,
    );
    if (open) return open.id;
    return (
      await write(
        'INSERT INTO privacy_requests(user_id,kind,child_id) VALUES(?,?,?)',
        [u.id, p.kind, p.childId ?? null],
        cx,
      )
    ).insertId;
  });
  r.status(201).json({ id: result });
});
privacyRouter.get('/privacy/admin/access', admin, async (_q, r) =>
  r.json({ scope: await adminScope(uid(r)) }),
);
privacyRouter.get('/privacy/admin/roles', admin, async (_q, r) => {
  if ((await adminScope(uid(r))) !== 'super')
    throw new HttpError(403, 'Chỉ quản trị cấp cao có thể phân quyền.');
  r.json(
    (
      await rows(
        "SELECT u.UserID id,u.FullName name,u.Email email,u.IsActive active,COALESCE(p.scope,'super') scope FROM users u LEFT JOIN privacy_admin_roles p ON p.user_id=u.UserID WHERE u.Role='admin' ORDER BY u.UserID",
      )
    ).map((x) => ({ ...x, active: !!x.active })),
  );
});
privacyRouter.post('/privacy/admin/roles', admin, async (q, r) => {
  const by = uid(r);
  if ((await adminScope(by)) !== 'super')
    throw new HttpError(403, 'Chỉ quản trị cấp cao có thể tạo tài khoản quản trị.');
  const p = z
    .object({
      name: z.string().trim().min(2).max(100),
      email: z
        .string()
        .trim()
        .email()
        .max(150)
        .transform((x) => x.toLowerCase()),
      password: z.string().min(12).max(72),
      scope: z.enum(staffScopes),
    })
    .parse(q.body);
  const encoded = await passwordHash(p.password);
  const id = await tx(async (cx) => {
    const scope = await one(
      'SELECT scope FROM privacy_admin_roles WHERE user_id=? FOR UPDATE',
      [by],
      cx,
    );
    if (scope && scope.scope !== 'super') throw new HttpError(403, 'Quyền quản trị vừa thay đổi.');
    const created = await write(
      "INSERT INTO users(FullName,Email,PasswordHash,Role) VALUES (?,?,?,'admin')",
      [p.name, p.email, encoded],
      cx,
    );
    await write(
      'INSERT INTO privacy_admin_roles(user_id,scope) VALUES(?,?)',
      [created.insertId, p.scope],
      cx,
    );
    await audit(cx, by, 'privacy.scoped_admin.created', 'user', created.insertId, p.scope);
    return created.insertId;
  });
  r.status(201).json({ id });
});
privacyRouter.get('/privacy/admin/roles/audit', admin, async (_q, r) => {
  if ((await adminScope(uid(r))) !== 'super')
    throw new HttpError(403, 'Chỉ quản trị cấp cao xem nhật ký phân quyền.');
  r.json(
    await rows(`SELECT a.AuditID id,a.Action action,a.TargetID targetId,a.Detail detail,a.CreatedAt createdAt,
  u.FullName actor,t.FullName target FROM admin_audit a LEFT JOIN users u ON u.UserID=a.AdminID
  LEFT JOIN users t ON t.UserID=a.TargetID WHERE a.TargetType='user' AND a.Action IN
  ('privacy.scoped_admin.created','privacy.scope.updated','privacy.scope.suspended','privacy.scope.restored')
  ORDER BY a.AuditID DESC LIMIT 100`),
  );
});
async function mutateStaff(
  by: number,
  target: number,
  work: (cx: PoolConnection, row: { scope: Scope; active: number }) => Promise<void>,
) {
  if (by === target)
    throw new HttpError(409, 'Không thể tự thay đổi quyền hoặc trạng thái của mình.');
  await tx(async (cx) => {
    // Roll all staff changes through one stable row lock, then verify the actor and target again.
    await one(
      "SELECT UserID FROM users WHERE Role='admin' ORDER BY UserID LIMIT 1 FOR UPDATE",
      [],
      cx,
    );
    const actor = await one<{ scope: Scope }>(
      `SELECT COALESCE(p.scope,'super') scope FROM users u
   LEFT JOIN privacy_admin_roles p ON p.user_id=u.UserID WHERE u.UserID=? AND u.Role='admin' AND u.IsActive=1 FOR UPDATE`,
      [by],
      cx,
    );
    if (actor?.scope !== 'super') throw new HttpError(403, 'Chỉ quản trị cấp cao được phân quyền.');
    const staff = await one<{ scope: Scope; active: number }>(
      `SELECT COALESCE(p.scope,'super') scope,u.IsActive active FROM users u
   LEFT JOIN privacy_admin_roles p ON p.user_id=u.UserID WHERE u.UserID=? AND u.Role='admin' FOR UPDATE`,
      [target],
      cx,
    );
    if (!staff) throw new HttpError(404, 'Không tìm thấy quản trị viên.');
    if (staff.scope === 'super')
      throw new HttpError(409, 'Không sửa hoặc tạm ngưng tài khoản quản trị cấp cao tại đây.');
    await work(cx, staff);
  });
}
const roleReason = z.string().trim().min(5).max(240);
privacyRouter.put('/privacy/admin/roles/:id', admin, async (q, r) => {
  const target = positive.parse(q.params.id),
    by = uid(r);
  const p = z
    .object({
      scope: z.enum(staffScopes),
      expectedScope: z.enum(staffScopes),
      confirm: z.literal(true),
      reason: roleReason,
    })
    .parse(q.body);
  await mutateStaff(by, target, async (cx, a) => {
    if (!a.active || a.scope !== p.expectedScope)
      throw new HttpError(409, 'Trạng thái hoặc quyền vừa đổi. Hãy tải lại danh sách.');
    if (a.scope === p.scope) return;
    await write('UPDATE privacy_admin_roles SET scope=? WHERE user_id=?', [p.scope, target], cx);
    await write('UPDATE users SET SessionVersion=SessionVersion+1 WHERE UserID=?', [target], cx);
    await audit(
      cx,
      by,
      'privacy.scope.updated',
      'user',
      target,
      a.scope + ' → ' + p.scope + ' · ' + p.reason,
    );
  });
  r.json({ ok: true });
});
privacyRouter.patch('/privacy/admin/roles/:id/status', admin, async (q, r) => {
  const target = positive.parse(q.params.id),
    by = uid(r);
  const p = z
    .object({
      active: z.boolean(),
      expectedActive: z.boolean(),
      confirm: z.literal(true),
      reason: roleReason,
    })
    .parse(q.body);
  await mutateStaff(by, target, async (cx, a) => {
    if (!!a.active !== p.expectedActive)
      throw new HttpError(409, 'Trạng thái vừa đổi. Hãy tải lại danh sách.');
    if (!!a.active === p.active) return;
    await write(
      'UPDATE users SET IsActive=?,SessionVersion=SessionVersion+1 WHERE UserID=?',
      [+p.active, target],
      cx,
    );
    await audit(
      cx,
      by,
      p.active ? 'privacy.scope.restored' : 'privacy.scope.suspended',
      'user',
      target,
      p.reason,
    );
  });
  r.json({ ok: true });
});
privacyRouter.get('/privacy/admin/requests', admin, async (_q, r) =>
  r.json(
    await rows(
      "SELECT id, user_id userId,kind,child_id childId,status,opened_at openedAt,acknowledged_at acknowledgedAt,closed_at closedAt,note FROM privacy_requests ORDER BY FIELD(status,'open','reviewing','partially_completed','rejected','completed'),id DESC LIMIT 100",
    ),
  ),
);
privacyRouter.patch('/privacy/admin/requests/:id', admin, async (q, r) => {
  const id = positive.parse(q.params.id),
    by = uid(r),
    p = z
      .object({
        action: z.enum(['acknowledge', 'execute', 'reject', 'record_manual']),
        note: z.string().trim().max(500).optional(),
      })
      .parse(q.body);
  if (['reject', 'record_manual'].includes(p.action) && (!p.note || p.note.length < 15))
    throw new HttpError(400, 'Cần ghi rõ lý do hoặc phần đã xử lý (ít nhất 15 ký tự).');
  await tx(async (cx) => {
    const req = await one('SELECT * FROM privacy_requests WHERE id=? FOR UPDATE', [id], cx);
    if (!req) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
    if (!['open', 'reviewing'].includes(req.status))
      throw new HttpError(409, 'Yêu cầu đã được xử lý.');
    const close = async (status: string, note: string) =>
      write(
        'UPDATE privacy_requests SET status=?,note=?,acknowledged_at=COALESCE(acknowledged_at,NOW()),closed_at=NOW() WHERE id=?',
        [status, note, id],
        cx,
      );
    if (p.action === 'acknowledge') {
      await write(
        "UPDATE privacy_requests SET status='reviewing',note=?,acknowledged_at=COALESCE(acknowledged_at,NOW()) WHERE id=?",
        [p.note || 'Đã tiếp nhận; đang xác minh phạm vi yêu cầu.', id],
        cx,
      );
    } else if (p.action === 'reject') {
      await close('rejected', p.note!);
    } else if (p.action === 'record_manual') {
      await close('partially_completed', p.note!);
    } else if (req.kind === 'evidence') {
      const all = await rows(
        'SELECT d.DocID id FROM tutor_documents d JOIN tutors t ON t.TutorID=d.TutorID WHERE t.UserID=? AND d.PurgedAt IS NULL ORDER BY d.DocID FOR UPDATE',
        [req.user_id],
        cx,
      );
      for (const d of all) await purgeDocument(cx, d.id);
      await close(
        'completed',
        'Đã gỡ ảnh minh chứng khỏi hệ thống đang hoạt động; tác vụ nền xử lý tệp lưu. Chỉ giữ trạng thái xác minh cần thiết.',
      );
    } else if (req.kind === 'child') {
      const child = await one(
        'SELECT id FROM family_children WHERE id=? AND guardian_id=? FOR UPDATE',
        [req.child_id, req.user_id],
        cx,
      );
      if (child) {
        const homework = await rows(
          'SELECT h.assignment_key assignmentKey,h.submission_key submissionKey FROM homework_details h JOIN booking_children bc ON bc.request_id=h.request_id WHERE bc.child_id=? FOR UPDATE',
          [req.child_id],
          cx,
        );
        for (const item of homework) {
          await queuePrivateDelete(cx, 'learning', item.assignmentKey);
          await queuePrivateDelete(cx, 'learning', item.submissionKey);
        }
        await write(
          'DELETE l FROM lesson_logs l JOIN booking_children bc ON bc.request_id=l.RequestID WHERE bc.child_id=?',
          [req.child_id],
          cx,
        );
        await write(
          'DELETE a FROM learning_results a JOIN booking_children bc ON bc.request_id=a.request_id WHERE bc.child_id=?',
          [req.child_id],
          cx,
        );
        await write(
          'DELETE FROM learning_goals WHERE child_id=? AND student_id=?',
          [req.child_id, req.user_id],
          cx,
        );
        await write(
          "UPDATE tutor_requests r JOIN booking_children bc ON bc.request_id=r.RequestID SET r.Message='' WHERE bc.child_id=?",
          [req.child_id],
          cx,
        );
        // Keep only a non-identifying tombstone, to block a tutor from recreating a deleted journal.
        await write(
          "UPDATE family_children SET nickname='Đã xóa',grade_label='',withdrawn_at=COALESCE(withdrawn_at,NOW()) WHERE id=?",
          [req.child_id],
          cx,
        );
        await write('DELETE FROM family_consents WHERE child_id=?', [req.child_id], cx);
      }
      await close(
        'partially_completed',
        'Đã xóa tên gợi nhớ, cấp học, nhật ký, tệp bài tập, kết quả, mục tiêu học tập và lời nhắn đặt lịch của hồ sơ. Lịch giao dịch, bản sao lưu hoặc bản do bên thứ ba lưu cần kiểm tra riêng.',
      );
    } else
      throw new HttpError(
        409,
        'Xóa dữ liệu toàn tài khoản cần đối chiếu giao dịch, dữ liệu liên đới và bản sao lưu; không tự động.',
      );
    await audit(cx, by, 'privacy.request.' + p.action, 'privacy_request', id);
  });
  void runPrivacyMaintenance().catch((e) =>
    console.error(JSON.stringify({ event: 'privacy.cleanup.failed', code: e.code || 'error' })),
  );
  r.json({ ok: true });
});
