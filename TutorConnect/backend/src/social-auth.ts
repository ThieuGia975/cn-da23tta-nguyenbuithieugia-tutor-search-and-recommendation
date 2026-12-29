import { securityFor, startMfa } from './account-security.js';
/* Authentication only. No Google Workspace grants or provider tokens are persisted. */
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual } from 'node:crypto';
import type { JsonWebKey } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { cookie, cookieOptions, passwordHash, readUser, tokenFor, verifyPassword } from './auth.js';
import { expireAccountLock } from './account-moderation.js';
import { one, tx, write } from './db.js';
import { HttpError, type User } from './domain.js';

const providerNames = z.enum(['google', 'facebook']);
const roles = z.enum(['student', 'tutor']);
const intents = z.enum(['login', 'register', 'link']);
type Provider = z.infer<typeof providerNames>;
type SocialRole = z.infer<typeof roles>;
type Intent = z.infer<typeof intents>;
type Settings = {
  provider: Provider;
  origin: string;
  clientId: string;
  clientSecret: string;
  version: string;
};
type Identity = { subject: string; email?: string; name?: string };
type Flow = {
  provider: Provider;
  role: SocialRole;
  intent: Intent;
  return_to: string | null;
  verifier: string | null;
  nonce: string | null;
  actor_id: number | null;
  actor_version: number | null;
};
type Account = User & { active: number; sessionVersion: number };
type Failure =
  | 'failed'
  | 'cancelled'
  | 'collision'
  | 'no-account'
  | 'role'
  | 'disabled'
  | 'no-email'
  | 'locked'
  | 'email-mismatch'
  | 'already-linked';
class SocialFailure extends Error {
  constructor(readonly reason: Failure) {
    super(reason);
  }
}
const fail = (reason: Failure = 'failed'): never => {
  throw new SocialFailure(reason);
};

const basePath = '/api/auth/social';
const flowCookie = 'tc_social_state';
const ttlMs = 10 * 60 * 1000;
const random = () => randomBytes(32).toString('base64url');
const digest = (s: string) => createHash('sha256').update(s).digest();
const email = z
  .string()
  .trim()
  .email()
  .max(255)
  .transform((s) => s.toLowerCase());
const statePattern = /^[\w-]{43}$/;

export function trustedSocialOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    return (u.protocol === 'https:' || (u.protocol === 'http:' && local)) &&
      u.pathname === '/' &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
      ? u.origin
      : null;
  } catch {
    return null;
  }
}
function settings(provider: Provider): Settings | null {
  const origin = trustedSocialOrigin(process.env.APP_BASE_URL);
  if (!origin) return null;
  const clientId = (
    provider === 'google' ? process.env.GOOGLE_LOGIN_CLIENT_ID : process.env.FACEBOOK_LOGIN_APP_ID
  )?.trim();
  const clientSecret = (
    provider === 'google'
      ? process.env.GOOGLE_LOGIN_CLIENT_SECRET
      : process.env.FACEBOOK_LOGIN_APP_SECRET
  )?.trim();
  const version = process.env.FACEBOOK_LOGIN_GRAPH_VERSION?.trim() || 'v25.0';
  if (
    !clientId ||
    !clientSecret ||
    (provider === 'facebook' && (!/^v\d{2}\.0$/.test(version) || !/^\d{1,40}$/.test(clientId)))
  )
    return null;
  return { provider, origin, clientId, clientSecret, version };
}
const redirectUri = (s: Settings) => s.origin + basePath + '/' + s.provider + '/callback';
const flowOptions = (secure: boolean) => ({ ...cookieOptions, path: basePath, secure });

export function socialReturnTo(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500 || /[\\\x00-\x1f\x7f]/.test(value))
    return null;
  return /^\/tutors\/[1-9]\d*(?:\?[^#]*)?(?:#(?:dat-lich|goi-hoc))?$/.test(value) ||
    /^\/courses\/[1-9]\d*$/.test(value)
    ? value
    : null;
}
function failureRedirect(f: Flow | null, reason: Failure) {
  if (f?.intent === 'link') return '/' + f.role + '/profile?social=' + reason;
  if (f?.intent === 'register') return '/register?role=' + f.role + '&social=' + reason;
  return '/login/' + (f?.role || 'student') + '?social=' + reason;
}
function subjectKey(s: Settings, subject: string) {
  return digest([s.provider, s.clientId, subject].join('\x00'));
}

export function socialAuthorizationUrl(
  s: Settings,
  state: string,
  verifier: string | null,
  nonce: string | null,
) {
  const isGoogle = s.provider === 'google';
  const u = new URL(
    isGoogle
      ? 'https://accounts.google.com/o/oauth2/v2/auth'
      : 'https://www.facebook.com/' + s.version + '/dialog/oauth',
  );
  u.search = new URLSearchParams({
    client_id: s.clientId,
    redirect_uri: redirectUri(s),
    response_type: 'code',
    scope: isGoogle ? 'openid email profile' : 'email,public_profile',
    state,
  }).toString();
  if (isGoogle) {
    if (!verifier || !nonce) throw new Error('Missing Google flow data');
    u.searchParams.set('code_challenge', digest(verifier).toString('base64url'));
    u.searchParams.set('code_challenge_method', 'S256');
    u.searchParams.set('nonce', nonce);
    u.searchParams.set('prompt', 'select_account');
  }
  return u.toString();
}
async function getJSON(
  fetcher: typeof fetch,
  url: string | URL,
  init: RequestInit = {},
): Promise<Record<string, unknown>> {
  const r = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!r.ok) return fail();
  const body = await r.json();
  if (!body || Array.isArray(body) || typeof body !== 'object') return fail();
  return body as Record<string, unknown>;
}

let googleKeys: { expires: number; keys: Record<string, unknown>[] } | undefined;
async function googleKey(fetcher: typeof fetch, kid: string) {
  if (
    !googleKeys ||
    Date.now() >= googleKeys.expires ||
    !googleKeys.keys.some((x) => x.kid === kid)
  ) {
    const b = await getJSON(fetcher, 'https://www.googleapis.com/oauth2/v3/certs');
    if (!Array.isArray(b.keys)) return fail();
    const keys = b.keys.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) as Record<
      string,
      unknown
    >[];
    googleKeys = { keys, expires: Date.now() + 300000 };
  }
  const key = googleKeys.keys.find(
    (x) =>
      x.kid === kid &&
      x.kty === 'RSA' &&
      (x.alg === undefined || x.alg === 'RS256') &&
      (x.use === undefined || x.use === 'sig'),
  );
  if (!key) return fail();
  return createPublicKey({ key: key as JsonWebKey, format: 'jwk' });
}
async function googleIdentity(
  s: Settings,
  code: string,
  f: Flow,
  fetcher: typeof fetch,
): Promise<Identity> {
  if (!f.verifier || !f.nonce) return fail();
  const body = await getJSON(fetcher, 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: s.clientId,
      client_secret: s.clientSecret,
      redirect_uri: redirectUri(s),
      code_verifier: f.verifier,
    }),
  });
  if (typeof body.id_token !== 'string' || body.id_token.length > 10000) return fail();
  const header = jwt.decode(body.id_token, { complete: true })?.header;
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 200)
    return fail();
  const key = await googleKey(fetcher, header.kid);
  const claims = jwt.verify(body.id_token, key, {
    algorithms: ['RS256'],
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: s.clientId,
    clockTolerance: 20,
    maxAge: 600,
  });
  if (
    typeof claims === 'string' ||
    typeof claims.exp !== 'number' ||
    claims.nonce !== f.nonce ||
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    claims.sub.length > 255
  )
    return fail();
  if (
    ((Array.isArray(claims.aud) && claims.aud.length > 1) || claims.azp !== undefined) &&
    claims.azp !== s.clientId
  )
    return fail();
  const parsedEmail = email.safeParse(claims.email);
  return {
    subject: claims.sub,
    email: claims.email_verified === true && parsedEmail.success ? parsedEmail.data : undefined,
    name: typeof claims.name === 'string' ? claims.name : undefined,
  };
}

async function facebookIdentity(
  s: Settings,
  code: string,
  fetcher: typeof fetch,
): Promise<Identity> {
  const graph = 'https://graph.facebook.com/' + s.version + '/';
  // Meta documents a server-side authorization code exchange via this endpoint.
  const exchange = new URL(graph + 'oauth/access_token');
  exchange.search = new URLSearchParams({
    code,
    client_id: s.clientId,
    client_secret: s.clientSecret,
    redirect_uri: redirectUri(s),
  }).toString();
  const token = await getJSON(fetcher, exchange);
  const access = token.access_token;
  if (typeof access !== 'string' || !access || access.length > 8192) return fail();
  const inspect = new URL(graph + 'debug_token');
  inspect.searchParams.set('input_token', access);
  inspect.searchParams.set('access_token', s.clientId + '|' + s.clientSecret);
  const checked = await getJSON(fetcher, inspect);
  const d = checked.data as Record<string, unknown> | undefined;
  const time = Math.floor(Date.now() / 1000);
  if (
    d?.is_valid !== true ||
    d.app_id !== s.clientId ||
    (d.type !== undefined && d.type !== 'USER') ||
    typeof d.user_id !== 'string' ||
    !/^\d{1,80}$/.test(d.user_id) ||
    typeof d.expires_at !== 'number' ||
    (d.expires_at !== 0 && d.expires_at <= time) ||
    (typeof d.data_access_expires_at === 'number' &&
      d.data_access_expires_at !== 0 &&
      d.data_access_expires_at <= time)
  )
    return fail();
  const me = new URL(graph + 'me');
  me.searchParams.set('fields', 'id,name,email');
  me.searchParams.set(
    'appsecret_proof',
    createHmac('sha256', s.clientSecret).update(access).digest('hex'),
  );
  const profile = await getJSON(fetcher, me, { headers: { Authorization: 'Bearer ' + access } });
  if (profile.id !== d.user_id) return fail();
  const parsedEmail = email.safeParse(profile.email);
  return {
    subject: d.user_id,
    email: parsedEmail.success ? parsedEmail.data : undefined,
    name: typeof profile.name === 'string' ? profile.name : undefined,
  };
}

export async function readSocialIdentity(
  s: Settings,
  code: string,
  f: Flow,
  fetcher: typeof fetch = fetch,
) {
  return s.provider === 'google'
    ? googleIdentity(s, code, f, fetcher)
    : facebookIdentity(s, code, fetcher);
}

export async function ensureSocialAuth() {
  await write(`CREATE TABLE IF NOT EXISTS tc_social_identities (
  subject_key BINARY(32) PRIMARY KEY, user_id INT NOT NULL,
  provider ENUM('google','facebook') NOT NULL, linked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_tc_social_user_provider (user_id,provider),
  CONSTRAINT fk_tc_social_user FOREIGN KEY (user_id) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await write(`CREATE TABLE IF NOT EXISTS tc_social_flows (
  state_key BINARY(32) PRIMARY KEY, provider ENUM('google','facebook') NOT NULL,
  role ENUM('student','tutor') NOT NULL,intent ENUM('login','register','link') NOT NULL,
  return_to VARCHAR(500),verifier VARCHAR(64),nonce VARCHAR(64),actor_id INT,actor_version INT,
  expires_at DATETIME(3) NOT NULL,INDEX idx_tc_social_flow_expiry (expires_at)
 ) ENGINE=InnoDB`);
  await write('DELETE FROM tc_social_flows WHERE expires_at<=UTC_TIMESTAMP(3)');
}

async function takeFlow(state: string, provider: Provider): Promise<Flow | null> {
  return tx(async (cx) => {
    const key = digest(state);
    const f = await one<Flow>(
      'SELECT provider,role,intent,return_to,verifier,nonce,actor_id,actor_version FROM tc_social_flows WHERE state_key=? AND provider=? AND expires_at>UTC_TIMESTAMP(3) FOR UPDATE',
      [key, provider],
      cx,
    );
    if (f) await write('DELETE FROM tc_social_flows WHERE state_key=?', [key], cx);
    return f ?? null;
  });
}
const selected =
  'u.UserID id,u.FullName name,u.Email email,u.Role role,u.IsActive active,u.SessionVersion sessionVersion';
async function existingAccount(key: Buffer, role: SocialRole): Promise<Account | null> {
  let u = await one<Account>(
    `SELECT ${selected} FROM tc_social_identities i JOIN users u ON u.UserID=i.user_id WHERE i.subject_key=?`,
    [key],
  );
  if (!u) return null;
  if (u.role !== role) return fail('role');
  if (!u.active && (await expireAccountLock(u.id)))
    u = await one<Account>(`SELECT ${selected} FROM users u WHERE u.UserID=?`, [u.id]);
  if (!u?.active) return fail('locked');
  if (u.role !== role) return fail('role');
  return u;
}
const isDuplicate = (e: unknown) =>
  typeof e === 'object' && e !== null && 'code' in e && e.code === 'ER_DUP_ENTRY';

async function createSocialAccount(
  f: Flow,
  s: Settings,
  identity: Identity,
  key: Buffer,
): Promise<Account> {
  if (!identity.email) return fail('no-email');
  const address = identity.email;
  if (await one('SELECT 1 FROM users WHERE Email=?', [address])) return fail('collision');
  const candidate = identity.name?.replace(/[\x00-\x1f\x7f]/g, '').trim() || '';
  const name = Array.from(candidate).slice(0, 100).join('').trim();
  const displayName =
    name.length >= 2 ? name : f.role === 'tutor' ? 'Gia sư LearnBridge' : 'Học viên LearnBridge';
  // The unguessable password is not retained; this account is meant to sign in through the linked provider.
  const encoded = await passwordHash(random());
  try {
    return await tx(async (cx) => {
      const { insertId: id } = await write(
        'INSERT INTO users (FullName,Email,PasswordHash,Role) VALUES (?,?,?,?)',
        [displayName, address, encoded, f.role],
        cx,
      );
      await write(
        f.role === 'tutor'
          ? 'INSERT INTO tutors (UserID) VALUES (?)'
          : 'INSERT INTO student_profiles (UserID) VALUES (?)',
        [id],
        cx,
      );
      await write(
        'INSERT INTO tc_social_identities(subject_key,user_id,provider) VALUES (?,?,?)',
        [key, id, s.provider],
        cx,
      );
      if (s.provider === 'google')
        await write(
          'INSERT INTO account_security(user_id,email_verified_at) VALUES(?,UTC_TIMESTAMP())',
          [id],
          cx,
        );
      return { id, name: displayName, email: address, role: f.role, active: 1, sessionVersion: 0 };
    });
  } catch (e) {
    if (isDuplicate(e)) return fail('collision');
    throw e;
  }
}
async function linkIdentity(
  f: Flow,
  s: Settings,
  identity: Identity,
  key: Buffer,
  session: User | null,
) {
  if (!session || session.id !== f.actor_id || session.role !== f.role) return fail();
  if (!identity.email) return fail('no-email');
  const address = identity.email;
  try {
    await tx(async (cx) => {
      const u = await one<Account>(
        `SELECT ${selected} FROM users u WHERE u.UserID=? FOR UPDATE`,
        [session.id],
        cx,
      );
      if (!u?.active || u.role !== f.role || u.sessionVersion !== f.actor_version)
        return fail('locked');
      if (u.email.trim().toLowerCase() !== address) return fail('email-mismatch');
      const link = await one<{ user_id: number }>(
        'SELECT user_id FROM tc_social_identities WHERE subject_key=?',
        [key],
        cx,
      );
      if (link?.user_id === session.id) return; // Repeating the same explicit link is harmless.
      if (link) return fail('already-linked');
      await write(
        'INSERT INTO tc_social_identities(subject_key,user_id,provider) VALUES (?,?,?)',
        [key, session.id, s.provider],
        cx,
      );
    });
  } catch (e) {
    if (isDuplicate(e)) return fail('already-linked');
    throw e;
  }
}
const startFields = z.object({
  provider: providerNames,
  role: roles,
  intent: intents,
  returnTo: z.string().max(500).optional(),
  password: z.string().min(1).max(128).optional(),
});
const browserRate = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_q, r) => {
      r.status(429).json({ error: 'Quá nhiều lần thử. Vui lòng đợi rồi thử lại.' });
    },
  });

export function makeSocialAuthRouter(fetcher: typeof fetch = fetch) {
  const router = Router();
  router.get('/auth/social/providers', (_q, r) => {
    r.json({ google: !!settings('google'), facebook: !!settings('facebook') });
  });
  router.get('/auth/social/connections', async (q, r) => {
    const u = await readUser(q);
    if (!u) throw new HttpError(401, 'Vui lòng đăng nhập.');
    if (u.role === 'admin') throw new HttpError(403, 'Quản trị viên không dùng đăng nhập xã hội.');
    const [google, facebook] = await Promise.all(
      (['google', 'facebook'] as const).map(
        async (p) =>
          !!(await one('SELECT 1 FROM tc_social_identities WHERE user_id=? AND provider=?', [
            u.id,
            p,
          ])),
      ),
    );
    r.json({ google, facebook });
  });
  router.post('/auth/social/start', browserRate(), async (q, r) => {
    const p = startFields.parse(q.body);
    const s = settings(p.provider);
    if (!s) throw new HttpError(503, 'Phương thức đăng nhập này chưa được cấu hình.');
    const requestOrigin = q.get('Origin');
    if (requestOrigin && requestOrigin !== s.origin)
      throw new HttpError(403, 'Hãy mở LearnBridge bằng địa chỉ đã cấu hình để tiếp tục.');
    let actorId: number | null = null,
      actorVersion: number | null = null;
    if (p.intent === 'link') {
      const user = await readUser(q);
      if (!user) throw new HttpError(401, 'Vui lòng đăng nhập trước khi liên kết.');
      if (user.role !== p.role) throw new HttpError(403, 'Vai trò tài khoản không phù hợp.');
      const recorded = await one<{ encoded: string; version: number }>(
        'SELECT PasswordHash encoded,SessionVersion version FROM users WHERE UserID=? AND IsActive=1 AND Role=?',
        [user.id, p.role],
      );
      if (!p.password || !recorded || !(await verifyPassword(p.password, recorded.encoded)))
        throw new HttpError(401, 'Mật khẩu hiện tại không đúng.');
      // Read again after the password check: the session might have been revoked meanwhile.
      if ((await readUser(q))?.id !== user.id)
        throw new HttpError(401, 'Phiên đăng nhập đã hết hạn.');
      actorId = user.id;
      actorVersion = recorded.version;
    }
    const state = random(),
      verifier = p.provider === 'google' ? random() : null,
      nonce = p.provider === 'google' ? random() : null;
    const back = p.role === 'student' ? socialReturnTo(p.returnTo) : null;
    await write('DELETE FROM tc_social_flows WHERE expires_at<=UTC_TIMESTAMP(3) LIMIT 200');
    await write(
      `INSERT INTO tc_social_flows(state_key,provider,role,intent,return_to,verifier,nonce,actor_id,actor_version,expires_at)
   VALUES (?,?,?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 10 MINUTE))`,
      [digest(state), p.provider, p.role, p.intent, back, verifier, nonce, actorId, actorVersion],
    );
    r.cookie(flowCookie, state, {
      ...flowOptions(s.origin.startsWith('https:')),
      maxAge: ttlMs,
    }).json({ url: socialAuthorizationUrl(s, state, verifier, nonce) });
  });
  router.get('/auth/social/:provider/callback', browserRate(), async (q, r) => {
    // Prevent the provider callback query from being written to outgoing referrers.
    r.set('Referrer-Policy', 'no-referrer');
    const p = providerNames.safeParse(q.params.provider),
      state = q.query.state,
      browser = q.cookies?.[flowCookie];
    if (
      !p.success ||
      typeof state !== 'string' ||
      typeof browser !== 'string' ||
      !statePattern.test(state) ||
      !statePattern.test(browser) ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(browser))
    ) {
      r.redirect(303, failureRedirect(null, 'failed'));
      return;
    }
    const s = settings(p.data);
    let f: Flow | null = null;
    try {
      f = await takeFlow(state, p.data);
      r.clearCookie(flowCookie, flowOptions(!!s?.origin.startsWith('https:')));
      if (!f) return fail();
      if (!s) return fail('disabled');
      if (q.query.error !== undefined) return fail('cancelled');
      const code = q.query.code;
      if (typeof code !== 'string' || !code || code.length > 4096) return fail();
      const identity = await readSocialIdentity(s, code, f, fetcher),
        key = subjectKey(s, identity.subject);
      if (f.intent === 'link') {
        await linkIdentity(f, s, identity, key, await readUser(q));
        r.redirect(303, '/' + f.role + '/profile?social=linked');
        return;
      }
      const existing = await existingAccount(key, f.role);
      if (!existing && f.intent !== 'register') return fail('no-account');
      const u = existing ?? (await createSocialAccount(f, s, identity, key));
      if (s.provider === 'google' && identity.email === u.email.toLowerCase())
        await write(
          'INSERT INTO account_security(user_id,email_verified_at) VALUES(?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE email_verified_at=COALESCE(email_verified_at,UTC_TIMESTAMP())',
          [u.id],
        );
      if ((await securityFor(u.id))?.totp_secret) {
        await startMfa(q, r, u, u.sessionVersion);
        r.redirect(303, '/login/' + u.role + '?mfa=1');
        return;
      }
      r.cookie(cookie, tokenFor(u, u.sessionVersion), {
        ...cookieOptions,
        secure: s.origin.startsWith('https:'),
        maxAge: 7200000,
      });
      r.redirect(303, (f.role === 'student' ? socialReturnTo(f.return_to) : null) || '/' + f.role);
    } catch (e) {
      // Never log the raw provider response, error, URL, authorization code, or token.
      r.redirect(303, failureRedirect(f, e instanceof SocialFailure ? e.reason : 'failed'));
    }
  });
  return router;
}
export const socialAuthRouter = makeSocialAuthRouter();
