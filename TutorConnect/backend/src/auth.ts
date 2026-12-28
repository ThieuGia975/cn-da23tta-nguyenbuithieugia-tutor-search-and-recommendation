import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { hash, verify, Algorithm } from '@node-rs/argon2';
import bcrypt from 'bcryptjs';
import { one, write } from './db.js';
import { HttpError, type Role, type User } from './domain.js';
export const secret = process.env.JWT_SECRET || '';
if (secret.length < 32) throw new Error('JWT_SECRET phải dài ít nhất 32 ký tự.');
if (process.env.AUTH_MODE && !['local', 'public'].includes(process.env.AUTH_MODE))
  throw new Error('AUTH_MODE phải là local hoặc public.');
export const publicAuth = process.env.AUTH_MODE === 'public';
if (
  publicAuth &&
  (process.env.COOKIE_SECURE !== 'true' ||
    !process.env.APP_BASE_URL?.startsWith('https://') ||
    !process.env.ACCOUNT_SECURITY_KEY ||
    process.env.ACCOUNT_SECURITY_KEY.length < 32 ||
    process.env.ACCOUNT_SECURITY_KEY === secret ||
    secret.startsWith('local-demo'))
)
  throw new Error(
    'AUTH_MODE=public yêu cầu HTTPS, COOKIE_SECURE=true, JWT_SECRET và ACCOUNT_SECURITY_KEY riêng.',
  );
export const cookie = 'tc_session';
export const adminCookie = 'tc_admin_session';
export const isAdminRequest = (req: Request) =>
  /^\/admin-api(?:\/|\?|$)/i.test(req.originalUrl || '');
export const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.COOKIE_SECURE === 'true',
  path: '/',
};
export const adminCookieOptions = {
  ...cookieOptions,
  path: '/admin-api',
  sameSite: 'strict' as const,
};
export const sessionCookie = (req: Request) => (isAdminRequest(req) ? adminCookie : cookie);
export const sessionOptions = (req: Request) =>
  isAdminRequest(req) ? adminCookieOptions : cookieOptions;
export const passwordHash = (password: string) =>
  hash(password, { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
export function tokenFor(u: User, version = 0, mfa = false) {
  return jwt.sign(
    {
      sub: String(u.id),
      mfa,
      aud: u.role === 'admin' ? 'tutorconnect-admin' : 'tutorconnect',
      sv: version,
    },
    secret,
    { algorithm: 'HS256', expiresIn: '2h' },
  );
}
export async function verifyPassword(password: string, encoded: string) {
  try {
    return encoded.startsWith('$2')
      ? await bcrypt.compare(password, encoded.replace(/^\$2y\$/, '$2b$'))
      : await verify(encoded, password);
  } catch {
    return false;
  }
}
export async function upgradePassword(id: number, password: string, previous: string) {
  if (previous.startsWith('$2'))
    await write('UPDATE users SET PasswordHash=? WHERE UserID=? AND PasswordHash=?', [
      await passwordHash(password),
      id,
      previous,
    ]);
}
export async function readUser(req: Request): Promise<User | null> {
  const admin = isAdminRequest(req);
  const token = req.cookies?.[admin ? adminCookie : cookie];
  if (typeof token !== 'string') return null;
  let id = 0,
    version = 0,
    mfa = false;
  try {
    const p = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      audience: admin ? 'tutorconnect-admin' : 'tutorconnect',
    });
    if (typeof p === 'object') {
      id = Number(p.sub);
      version = p.sv === undefined ? 0 : p.sv;
      mfa = p.mfa === true;
    }
  } catch {
    return null;
  }
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(version) || version < 0)
    return null;
  const user = await one<User & { mfaEnabled: number; passwordChanged: string | null }>(
    'SELECT u.UserID id,u.FullName name,u.Email email,u.Role role,s.totp_secret IS NOT NULL mfaEnabled,s.password_changed_at passwordChanged FROM users u LEFT JOIN account_security s ON s.user_id=u.UserID WHERE u.UserID=? AND u.IsActive=1 AND u.SessionVersion=?',
    [id, version],
  );
  if (
    !user ||
    (user.role === 'admin') !== admin ||
    (user.mfaEnabled && !mfa) ||
    (publicAuth && admin && (!user.mfaEnabled || !user.passwordChanged || !mfa))
  )
    return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
export const gate =
  (...roles: Role[]): RequestHandler =>
  async (req, res, next) => {
    const u = await readUser(req);
    if (!u) throw new HttpError(401, 'Vui lòng đăng nhập.');
    if (roles.length && !roles.includes(u.role))
      throw new HttpError(403, 'Bạn không có quyền truy cập.');
    res.locals.user = u;
    next();
  };
