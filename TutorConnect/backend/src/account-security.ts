import { getAvatarUrl, readOwnAvatar, saveAvatar, removeAvatar } from './avatars.js';
import { Router, type Request, type Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import QRCode from 'qrcode';
import { one, rows, write, tx } from './db.js';
import {
  gate,
  isAdminRequest,
  passwordHash,
  readUser,
  secret,
  sessionCookie,
  sessionOptions,
  tokenFor,
  verifyPassword,
  publicAuth,
} from './auth.js';
import { HttpError, type User } from './domain.js';
import { disconnectAccount } from './account-moderation.js';

const key = createHash('sha256')
  .update(process.env.ACCOUNT_SECURITY_KEY || secret)
  .update('tc-account-security-v1')
  .digest();
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const digest = (v: string) => createHash('sha256').update(v).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const codeSchema = z.string().trim().min(6).max(32);
const passwordSchema = z
  .string()
  .min(12)
  .max(128)
  .refine(
    (v) => !['password', 'password1234', 'admin12345678', '123456789012'].includes(v.toLowerCase()),
    'Chọn mật khẩu riêng, không dùng mật khẩu mặc định.',
  );
const mailSchema = z
  .string()
  .trim()
  .email()
  .max(255)
  .transform((s) => s.toLowerCase());
const mailEnabled = () =>
  Boolean(process.env.ACCOUNT_MAIL_API_KEY && process.env.ACCOUNT_MAIL_FROM);
const pendingCookie = (req: Request) =>
  isAdminRequest(req) ? 'tc_admin_mfa_pending' : 'tc_mfa_pending';
const pendingOptions = (req: Request) => ({
  ...sessionOptions(req),
  path: isAdminRequest(req) ? '/admin-api' : '/api',
  sameSite: 'strict' as const,
});
type Security = {
  user_id: number;
  totp_secret: string | null;
  pending_secret: string | null;
  pending_valid: number;
  mfa_failures: number;
  mfa_locked: number;
  last_step: number | null;
  password_changed_at: string | null;
  email_verified_at: string | null;
};
type Account = User & { encoded: string; version: number; active: number };
const current = (r: Response) => r.locals.user as User;
const accountSql =
  'SELECT UserID id,FullName name,Email email,Role role,PasswordHash encoded,SessionVersion version,IsActive active FROM users WHERE UserID=?';
const securitySql =
  'SELECT user_id,totp_secret,pending_secret,COALESCE(pending_until>UTC_TIMESTAMP(),0) pending_valid,last_step,password_changed_at,email_verified_at,mfa_failures,COALESCE(mfa_locked_until>UTC_TIMESTAMP(),0) mfa_locked FROM account_security WHERE user_id=?';
const limits = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (q, r) =>
    r.locals.user?.id
      ? 'account:' + r.locals.user.id
      : ipKeyGenerator(q.ip || q.socket.remoteAddress || '127.0.0.1'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_q, r) => r.status(429).json({ error: 'Quá nhiều lần thử. Vui lòng đợi rồi thử lại.' }),
});
const emailLimits = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_q, r) => r.status(429).json({ error: 'Vui lòng đợi trước khi yêu cầu lại.' }),
});
export function encodeBase32(input: Buffer) {
  let value = 0,
    bits = 0,
    out = '';
  for (const b of input) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
export function decodeBase32(input: string) {
  let value = 0,
    bits = 0;
  const result: number[] = [];
  for (const c of input) {
    const n = alphabet.indexOf(c);
    if (n < 0) throw new Error('invalid Base32');
    value = (value << 5) | n;
    bits += 5;
    if (bits >= 8) {
      result.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(result);
}
export function totpAt(seed: string, step: number, digits = 6) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', decodeBase32(seed)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}
function matchStep(seed: string, raw: string, last: number | null) {
  if (!/^\d{6}$/.test(raw)) return null;
  const n = Math.floor(Date.now() / 30000);
  for (const step of [n, n - 1, n + 1]) {
    if (
      step > Number(last ?? -1) &&
      timingSafeEqual(Buffer.from(raw), Buffer.from(totpAt(seed, step)))
    )
      return step;
  }
  return null;
}
function seal(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  const bytes = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
}
function open(value: string) {
  const bytes = Buffer.from(value, 'base64url'),
    cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8');
}
export async function ensureAccountSecurity() {
  await write(`CREATE TABLE IF NOT EXISTS account_security (
 user_id INT PRIMARY KEY,totp_secret VARCHAR(200),pending_secret VARCHAR(200),pending_until DATETIME,
 last_step BIGINT,password_changed_at DATETIME,email_verified_at DATETIME,
 mfa_failures INT NOT NULL DEFAULT 0,mfa_locked_until DATETIME,
 FOREIGN KEY(user_id) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  const columns = await rows<{ Field: string }>('SHOW COLUMNS FROM account_security');
  if (!columns.some((x) => x.Field === 'mfa_failures'))
    await write('ALTER TABLE account_security ADD COLUMN mfa_failures INT NOT NULL DEFAULT 0');
  if (!columns.some((x) => x.Field === 'mfa_locked_until'))
    await write('ALTER TABLE account_security ADD COLUMN mfa_locked_until DATETIME');
  await write(`CREATE TABLE IF NOT EXISTS account_recovery_codes (
 user_id INT NOT NULL,code_hash CHAR(64) NOT NULL,PRIMARY KEY(user_id,code_hash),
 FOREIGN KEY(user_id) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await write(`CREATE TABLE IF NOT EXISTS account_mfa_challenges (
 challenge_hash CHAR(64) PRIMARY KEY,user_id INT NOT NULL,session_version INT NOT NULL,role VARCHAR(10) NOT NULL,
 expires_at DATETIME NOT NULL,attempts INT NOT NULL DEFAULT 0,INDEX(expires_at),
 FOREIGN KEY(user_id) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await write(`CREATE TABLE IF NOT EXISTS account_mail_tokens (
 token_hash CHAR(64) PRIMARY KEY,user_id INT NOT NULL,kind ENUM('email','reset') NOT NULL,new_email VARCHAR(255),
 session_version INT NOT NULL,expires_at DATETIME NOT NULL,INDEX(expires_at),INDEX(user_id,kind),
 FOREIGN KEY(user_id) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await write(`CREATE TABLE IF NOT EXISTS account_security_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id INT NOT NULL,event VARCHAR(40) NOT NULL,created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 INDEX(user_id,id),FOREIGN KEY(user_id) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
}
export async function securityFor(id: number) {
  return one<Security>(securitySql, [id]);
}
export async function record(id: number, event: string) {
  await write('INSERT INTO account_security_events(user_id,event) VALUES(?,?)', [id, event]);
}
async function lockSecurity(id: number, cx: Parameters<Parameters<typeof tx>[0]>[0]) {
  await write('INSERT IGNORE INTO account_security(user_id) VALUES(?)', [id], cx);
  return (await one<Security>(securitySql + ' FOR UPDATE', [id], cx))!;
}
async function proveSecond(
  s: Security,
  code: string | undefined,
  cx: Parameters<Parameters<typeof tx>[0]>[0],
) {
  if (!s.totp_secret) return true;
  if (!code) return false;
  const step = matchStep(open(s.totp_secret), code, s.last_step);
  if (step !== null) {
    await write('UPDATE account_security SET last_step=? WHERE user_id=?', [step, s.user_id], cx);
    return true;
  }
  const normalized = code.toUpperCase().replace(/-/g, '');
  if (!/^[A-F0-9]{24}$/.test(normalized)) return false;
  return !!(
    await write(
      'DELETE FROM account_recovery_codes WHERE user_id=? AND code_hash=?',
      [s.user_id, digest(normalized)],
      cx,
    )
  ).affectedRows;
}
async function requireAccount(
  q: Request,
  r: Response,
  p: { password: string; code?: string },
  work: (a: Account, s: Security, cx: Parameters<Parameters<typeof tx>[0]>[0]) => Promise<void>,
) {
  const actor = current(r);
  return tx(async (cx) => {
    const a = await one<Account>(accountSql + ' FOR UPDATE', [actor.id], cx);
    if (
      !a?.active ||
      !(await verifyPassword(p.password, a.encoded)) ||
      (await readUser(q))?.id !== actor.id
    )
      throw new HttpError(400, 'Mật khẩu hiện tại không đúng hoặc phiên đã hết hạn.');
    const s = await lockSecurity(a.id, cx);
    if (!(await proveSecond(s, p.code, cx)))
      throw new HttpError(400, 'Mã xác thực không đúng hoặc đã được sử dụng.');
    await work(a, s, cx);
    return a;
  });
}
function issue(q: Request, r: Response, a: User, version: number, mfa: boolean) {
  r.cookie(sessionCookie(q), tokenFor(a, version, mfa), { ...sessionOptions(q), maxAge: 7200000 });
}
export async function startMfa(q: Request, r: Response, a: User, version: number) {
  const token = random();
  if ((await securityFor(a.id))?.mfa_locked)
    throw new HttpError(429, 'Xác thực tạm khóa. Vui lòng thử lại sau 15 phút.');
  await write('DELETE FROM account_mail_tokens WHERE expires_at<=UTC_TIMESTAMP() LIMIT 500');
  await write(
    'DELETE FROM account_mfa_challenges WHERE expires_at<=UTC_TIMESTAMP() OR (user_id=? AND role=?)',
    [a.id, a.role],
  );
  await write(
    'INSERT INTO account_mfa_challenges(challenge_hash,user_id,session_version,role,expires_at) VALUES(?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE))',
    [digest(token), a.id, version, a.role],
  );
  r.clearCookie(sessionCookie(q), sessionOptions(q));
  r.cookie(pendingCookie(q), token, { ...pendingOptions(q), maxAge: 300000 });
}
export function clearMfa(q: Request, r: Response) {
  r.clearCookie(pendingCookie(q), pendingOptions(q));
}
const router = Router();
export const securityRouter = router;
router.get('/auth/mfa/pending', async (q, r) => {
  const token = q.cookies?.[pendingCookie(q)];
  const row =
    typeof token === 'string'
      ? await one(
          'SELECT role FROM account_mfa_challenges WHERE challenge_hash=? AND expires_at>UTC_TIMESTAMP() AND attempts<5',
          [digest(token)],
        )
      : null;
  r.json({ pending: !!row, role: row?.role ?? null });
});
router.post('/auth/mfa/verify', limits, async (q, r) => {
  const { code } = z.object({ code: codeSchema }).strict().parse(q.body);
  const token = q.cookies?.[pendingCookie(q)];
  if (typeof token !== 'string')
    throw new HttpError(400, 'Phiên xác thực đã hết hạn. Hãy đăng nhập lại.');
  const result = await tx(async (cx) => {
    const ch = await one(
      'SELECT * FROM account_mfa_challenges WHERE challenge_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
      [digest(token)],
      cx,
    );
    if (!ch || ch.attempts >= 5 || (ch.role === 'admin') !== isAdminRequest(q)) return null;
    const a = await one<Account>(accountSql + ' FOR UPDATE', [ch.user_id], cx);
    if (!a?.active || a.role !== ch.role || a.version !== ch.session_version) return null;
    const s = await lockSecurity(a.id, cx);
    if (
      s.mfa_locked ||
      !s.totp_secret ||
      (publicAuth && a.role === 'admin' && !s.password_changed_at)
    )
      return null;
    if (!(await proveSecond(s, code, cx))) {
      await write(
        'UPDATE account_mfa_challenges SET attempts=attempts+1 WHERE challenge_hash=?',
        [digest(token)],
        cx,
      );
      const failures = s.mfa_failures + 1;
      await write(
        'UPDATE account_security SET mfa_failures=?,mfa_locked_until=IF(? >= 10,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE),NULL) WHERE user_id=?',
        [failures >= 10 ? 0 : failures, failures, a.id],
        cx,
      );
      return null;
    }
    await write(
      'UPDATE account_security SET mfa_failures=0,mfa_locked_until=NULL WHERE user_id=?',
      [a.id],
      cx,
    );
    await write('DELETE FROM account_mfa_challenges WHERE challenge_hash=?', [digest(token)], cx);
    return a;
  });
  if (!result)
    throw new HttpError(
      400,
      'Mã không hợp lệ, đã dùng hoặc phiên đã hết hạn. Sau 5 lần sai, hãy đăng nhập lại.',
    );
  clearMfa(q, r);
  issue(q, r, result, result.version, true);
  await record(result.id, 'mfa_login');
  r.json({ id: result.id, name: result.name, email: result.email, role: result.role });
});
router.post('/auth/mfa/cancel', async (q, r) => {
  const token = q.cookies?.[pendingCookie(q)];
  if (typeof token === 'string')
    await write('DELETE FROM account_mfa_challenges WHERE challenge_hash=?', [digest(token)]);
  clearMfa(q, r);
  r.json({ ok: true });
});
router.get('/account/security', gate(), async (_q, r) => {
  const a = current(r),
    s = await securityFor(a.id);
  const recovery = await one('SELECT COUNT(*) n FROM account_recovery_codes WHERE user_id=?', [
    a.id,
  ]);
  r.json({
    name: a.name,
    email: a.email,
    role: a.role,
    avatar: (await getAvatarUrl(a.id))
      ? (isAdminRequest(_q) ? '/admin-api' : '/api') + '/account/avatar?v=' + Date.now()
      : null,
    phone: (await one('SELECT Phone phone FROM users WHERE UserID=?', [a.id]))?.phone || '',
    mfaEnabled: !!s?.totp_secret,
    mfaRequired: publicAuth && a.role === 'admin',
    passwordChanged: !!s?.password_changed_at,
    emailVerified: !!s?.email_verified_at,
    mailEnabled: mailEnabled(),
    recoveryLeft: Number(recovery?.n || 0),
    events: await rows(
      'SELECT event,created_at FROM account_security_events WHERE user_id=? ORDER BY id DESC LIMIT 12',
      [a.id],
    ),
  });
});
router.get('/account/avatar', gate(), async (_q, r) => {
  const a = await readOwnAvatar(current(r).id);
  r.type(a.mime).send(a.payload);
});
router.post('/account/avatar', gate(), limits, async (q, r) =>
  r.json(await saveAvatar(current(r).id, q.body)),
);
router.delete('/account/avatar', gate(), limits, async (_q, r) =>
  r.json(await removeAvatar(current(r).id)),
);
router.patch('/account/profile', gate(), limits, async (q, r) => {
  const p = z
    .object({
      name: z.string().trim().min(2).max(100),
      phone: z
        .string()
        .trim()
        .max(20)
        .refine((v) => !v || /^[+0-9 .()-]{8,20}$/.test(v)),
    })
    .strict()
    .parse(q.body);
  await write('UPDATE users SET FullName=?,Phone=? WHERE UserID=?', [
    p.name,
    p.phone,
    current(r).id,
  ]);
  r.json({ ok: true });
});
const proof = z.object({ password: z.string().min(1).max(128), code: codeSchema.optional() });
router.post('/account/mfa/setup', gate(), limits, async (q, r) => {
  const p = proof.strict().parse(q.body);
  const seed = encodeBase32(randomBytes(20)),
    a = await requireAccount(q, r, p, async (a, s, cx) => {
      if (s.totp_secret) throw new HttpError(409, 'Xác thực hai bước đã bật.');
      await write(
        'UPDATE account_security SET pending_secret=?,pending_until=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE) WHERE user_id=?',
        [seal(seed), a.id],
        cx,
      );
    });
  const uri =
    'otpauth://totp/' +
    encodeURIComponent('LearnBridge:' + a.email) +
    '?secret=' +
    seed +
    '&issuer=LearnBridge&algorithm=SHA1&digits=6&period=30';
  r.json({
    secret: seed,
    qr: await QRCode.toDataURL(uri, { width: 260, margin: 3, errorCorrectionLevel: 'M' }),
    expiresIn: 600,
  });
});
router.post('/account/mfa/enable', gate(), limits, async (q, r) => {
  const p = proof
    .extend({ activationCode: z.string().regex(/^\d{6}$/) })
    .strict()
    .parse(q.body);
  const codes = Array.from({ length: 8 }, () => randomBytes(12).toString('hex').toUpperCase());
  const a = await requireAccount(q, r, p, async (a, s, cx) => {
    if (s.totp_secret || !s.pending_secret || !s.pending_valid)
      throw new HttpError(409, 'Thiết lập đã hết hạn hoặc đã được kích hoạt.');
    const step = matchStep(open(s.pending_secret), p.activationCode, null);
    if (step === null) throw new HttpError(400, 'Mã OTP không đúng.');
    await write(
      'UPDATE account_security SET totp_secret=pending_secret,pending_secret=NULL,pending_until=NULL,last_step=? WHERE user_id=?',
      [step, a.id],
      cx,
    );
    await write('DELETE FROM account_recovery_codes WHERE user_id=?', [a.id], cx);
    for (const code of codes)
      await write(
        'INSERT INTO account_recovery_codes(user_id,code_hash) VALUES(?,?)',
        [a.id, digest(code)],
        cx,
      );
    await write('UPDATE users SET SessionVersion=SessionVersion+1 WHERE UserID=?', [a.id], cx);
  });
  disconnectAccount(a.id);
  issue(q, r, a, a.version + 1, true);
  await record(a.id, 'mfa_enabled');
  r.json({ recoveryCodes: codes });
});
router.post('/account/mfa/recovery', gate(), limits, async (q, r) => {
  const p = proof.strict().parse(q.body),
    codes = Array.from({ length: 8 }, () => randomBytes(12).toString('hex').toUpperCase());
  const a = await requireAccount(q, r, p, async (a, s, cx) => {
    if (!s.totp_secret) throw new HttpError(409, 'Chưa bật xác thực hai bước.');
    await write('DELETE FROM account_recovery_codes WHERE user_id=?', [a.id], cx);
    for (const code of codes)
      await write(
        'INSERT INTO account_recovery_codes(user_id,code_hash) VALUES(?,?)',
        [a.id, digest(code)],
        cx,
      );
  });
  await record(a.id, 'recovery_regenerated');
  r.json({ recoveryCodes: codes });
});
router.post('/account/mfa/disable', gate(), limits, async (q, r) => {
  if (publicAuth && current(r).role === 'admin')
    throw new HttpError(403, 'Quản trị viên bắt buộc bật 2FA ở chế độ công khai.');
  const p = proof.strict().parse(q.body);
  const a = await requireAccount(q, r, p, async (a, s, cx) => {
    if (!s.totp_secret) throw new HttpError(409, 'Chưa bật xác thực hai bước.');
    await write(
      'UPDATE account_security SET totp_secret=NULL,pending_secret=NULL,pending_until=NULL,last_step=NULL WHERE user_id=?',
      [a.id],
      cx,
    );
    await write('DELETE FROM account_recovery_codes WHERE user_id=?', [a.id], cx);
    await write('UPDATE users SET SessionVersion=SessionVersion+1 WHERE UserID=?', [a.id], cx);
  });
  disconnectAccount(a.id);
  issue(q, r, a, a.version + 1, false);
  await record(a.id, 'mfa_disabled');
  r.json({ ok: true });
});
router.post('/account/password', gate(), limits, async (q, r) => {
  const p = proof.extend({ newPassword: passwordSchema }).strict().parse(q.body);
  if (p.password === p.newPassword)
    throw new HttpError(400, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
  let enabled = false;
  const a = await requireAccount(q, r, p, async (a, s, cx) => {
    enabled = !!s.totp_secret;
    await write(
      'UPDATE users SET PasswordHash=?,SessionVersion=SessionVersion+1 WHERE UserID=?',
      [await passwordHash(p.newPassword), a.id],
      cx,
    );
    await write(
      'UPDATE account_security SET password_changed_at=UTC_TIMESTAMP(),pending_secret=NULL,pending_until=NULL WHERE user_id=?',
      [a.id],
      cx,
    );
  });
  disconnectAccount(a.id);
  issue(q, r, a, a.version + 1, enabled);
  await record(a.id, 'password_changed');
  r.json({ ok: true });
});
router.post('/account/sessions/revoke', gate(), limits, async (q, r) => {
  const p = proof.strict().parse(q.body);
  let enabled = false;
  const a = await requireAccount(q, r, p, async (a, s, cx) => {
    enabled = !!s.totp_secret;
    await write('UPDATE users SET SessionVersion=SessionVersion+1 WHERE UserID=?', [a.id], cx);
  });
  disconnectAccount(a.id);
  issue(q, r, a, a.version + 1, enabled);
  await record(a.id, 'sessions_revoked');
  r.json({ ok: true });
});
async function sendMail(to: string, subject: string, body: string) {
  if (!mailEnabled()) throw new HttpError(503, 'Dịch vụ email chưa được cấu hình.');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + process.env.ACCOUNT_MAIL_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: process.env.ACCOUNT_MAIL_FROM, to: [to], subject, text: body }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new HttpError(503, 'Dịch vụ email chưa gửi được. Vui lòng thử lại.');
}
router.post('/account/email/request', gate(), emailLimits, async (q, r) => {
  if (!mailEnabled()) throw new HttpError(503, 'Dịch vụ email chưa được cấu hình.');
  const p = proof.extend({ email: mailSchema }).strict().parse(q.body),
    token = random();
  const a = await requireAccount(q, r, p, async (a, _s, cx) => {
    if (await one('SELECT 1 FROM users WHERE Email=? AND UserID<>?', [p.email, a.id], cx))
      throw new HttpError(409, 'Email đã được sử dụng.');
    await write("DELETE FROM account_mail_tokens WHERE user_id=? AND kind='email'", [a.id], cx);
    await write(
      "INSERT INTO account_mail_tokens(token_hash,user_id,kind,new_email,session_version,expires_at) VALUES (?,?,'email',?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE))",
      [digest(token), a.id, p.email, a.version],
      cx,
    );
  });
  try {
    await sendMail(
      p.email,
      'LearnBridge – Xác minh email',
      'Mã xác minh dùng một lần, có hiệu lực 15 phút:\n' +
        token +
        '\nChỉ nhập mã trong Cài đặt tài khoản LearnBridge.',
    );
  } catch (e) {
    await write('DELETE FROM account_mail_tokens WHERE token_hash=?', [digest(token)]);
    throw e;
  }
  r.json({ ok: true });
});
router.post('/account/email/confirm', gate(), limits, async (q, r) => {
  const { token } = z
      .object({
        token: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9_-]{43}$/),
      })
      .strict()
      .parse(q.body),
    actor = current(r);
  const a = await tx(async (cx) => {
    const a = await one<Account>(accountSql + ' FOR UPDATE', [actor.id], cx);
    const t = await one(
      "SELECT * FROM account_mail_tokens WHERE user_id=? AND kind='email' AND token_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
      [actor.id, digest(token)],
      cx,
    );
    if (!a?.active || !t || t.session_version !== a.version || (await readUser(q))?.id !== a.id)
      throw new HttpError(400, 'Mã xác minh không hợp lệ hoặc đã hết hạn.');
    const s = await lockSecurity(a.id, cx);
    await write(
      'UPDATE users SET Email=?,SessionVersion=SessionVersion+1 WHERE UserID=?',
      [t.new_email, a.id],
      cx,
    );
    await write(
      'UPDATE account_security SET email_verified_at=UTC_TIMESTAMP() WHERE user_id=?',
      [a.id],
      cx,
    );
    await write('DELETE FROM account_mail_tokens WHERE user_id=?', [a.id], cx);
    return { ...a, email: t.new_email, mfa: !!s.totp_secret };
  });
  disconnectAccount(a.id);
  issue(q, r, a, a.version + 1, a.mfa);
  await record(a.id, 'email_verified');
  r.json({ ok: true });
});
router.get('/auth/password/status', (_q, r) =>
  r.json({ enabled: mailEnabled() && !isAdminRequest(_q) }),
);
router.post('/auth/password/request', emailLimits, async (q, r) => {
  if (isAdminRequest(q) || !mailEnabled())
    throw new HttpError(503, 'Khôi phục qua email chưa được bật.');
  const { email, role } = z
    .object({ email: mailSchema, role: z.enum(['student', 'tutor']) })
    .strict()
    .parse(q.body);
  const a = await one(
    'SELECT u.UserID id,u.Email email,u.SessionVersion version FROM users u JOIN account_security s ON s.user_id=u.UserID WHERE u.Email=? AND u.Role=? AND u.IsActive=1 AND s.email_verified_at IS NOT NULL',
    [email, role],
  );
  if (a) {
    const token = random();
    await tx(async (cx) => {
      await write("DELETE FROM account_mail_tokens WHERE user_id=? AND kind='reset'", [a.id], cx);
      await write(
        "INSERT INTO account_mail_tokens(token_hash,user_id,kind,session_version,expires_at) VALUES(?,?,'reset',?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE))",
        [digest(token), a.id, a.version],
        cx,
      );
    });
    try {
      await sendMail(
        a.email,
        'LearnBridge – Khôi phục mật khẩu',
        'Mã khôi phục dùng một lần, có hiệu lực 15 phút:\n' +
          token +
          '\nChỉ nhập mã ở trang khôi phục LearnBridge.',
      );
    } catch {
      await write('DELETE FROM account_mail_tokens WHERE token_hash=?', [digest(token)]);
    }
  }
  r.json({ ok: true });
});
router.post('/auth/password/reset', limits, async (q, r) => {
  if (isAdminRequest(q) || !mailEnabled())
    throw new HttpError(503, 'Khôi phục qua email chưa được bật.');
  const p = z
    .object({
      token: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{43}$/),
      newPassword: passwordSchema,
      role: z.enum(['student', 'tutor']),
      code: codeSchema.optional(),
    })
    .strict()
    .parse(q.body);
  const t = await one(
    "SELECT user_id FROM account_mail_tokens WHERE token_hash=? AND kind='reset' AND expires_at>UTC_TIMESTAMP()",
    [digest(p.token)],
  );
  if (!t) throw new HttpError(400, 'Mã khôi phục không hợp lệ hoặc hết hạn.');
  const id = await tx(async (cx) => {
    const a = await one<Account>(accountSql + ' FOR UPDATE', [t.user_id], cx);
    const token = await one(
      "SELECT * FROM account_mail_tokens WHERE token_hash=? AND kind='reset' AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
      [digest(p.token)],
      cx,
    );
    if (!a?.active || a.role !== p.role || !token || token.session_version !== a.version)
      throw new HttpError(400, 'Mã khôi phục không hợp lệ hoặc hết hạn.');
    const s = await lockSecurity(a.id, cx);
    if (!s.email_verified_at || !(await proveSecond(s, p.code, cx)))
      throw new HttpError(400, 'Mã xác thực không đúng hoặc không có email đã xác minh.');
    await write(
      'UPDATE users SET PasswordHash=?,SessionVersion=SessionVersion+1 WHERE UserID=?',
      [await passwordHash(p.newPassword), a.id],
      cx,
    );
    await write(
      'UPDATE account_security SET password_changed_at=UTC_TIMESTAMP(),pending_secret=NULL,pending_until=NULL WHERE user_id=?',
      [a.id],
      cx,
    );
    await write('DELETE FROM account_mail_tokens WHERE user_id=?', [a.id], cx);
    return a.id;
  });
  disconnectAccount(id);
  await record(id, 'password_reset');
  r.json({ ok: true });
});
