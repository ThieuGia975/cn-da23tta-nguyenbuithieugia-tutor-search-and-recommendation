// Run with the disposable local seed DB only: TC_RUN_ISOLATED=1 bash run.sh node backend/test/social-auth-flow.mjs
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import process from 'node:process';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.match(process.env.DB_NAME ?? '', /^tc(?:23|42)_\d+_\d+$/);
assert.equal(process.env.DB_HOST, '127.0.0.1');
assert.ok(process.env.DB_PASSWORD && process.env.JWT_SECRET);
const { ensureSocialAuth, makeSocialAuthRouter } = await import('../dist/social-auth.js');
const { db, one, write } = await import('../dist/db.js');
const { passwordHash, readUser, tokenFor } = await import('../dist/auth.js');

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const kid = 'synthetic-social-route-fixture';
const jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' };
const googleId = 'mock.apps.googleusercontent.com';
const facebookId = '867530900';
const fixtureCodes = new Map();
let fbFixture;
const providerFetch = async (input, init = {}) => {
  const u = new URL(input);
  if (u.href === 'https://www.googleapis.com/oauth2/v3/certs')
    return Response.json({ keys: [jwk] });
  if (u.href === 'https://oauth2.googleapis.com/token') {
    const fixture = fixtureCodes.get(init.body.get('code'));
    assert.equal(init.body.get('client_id'), googleId);
    assert.ok(init.body.get('code_verifier'));
    assert.equal(init.body.get('grant_type'), 'authorization_code');
    const token = jwt.sign(
      {
        sub: fixture.subject,
        iss: 'https://accounts.google.com',
        aud: googleId,
        nonce: fixture.nonce,
        email: fixture.email,
        email_verified: true,
        name: 'Mẫu đăng nhập',
      },
      keys.privateKey,
      { algorithm: 'RS256', keyid: kid, expiresIn: 90 },
    );
    return Response.json({ id_token: token });
  }
  assert.equal(u.origin, 'https://graph.facebook.com');
  if (u.pathname.endsWith('/oauth/access_token')) {
    fbFixture = fixtureCodes.get(u.searchParams.get('code'));
    return Response.json({ access_token: 'synthetic-facebook-access-token' });
  }
  if (u.pathname.endsWith('/debug_token')) {
    assert.equal(u.searchParams.get('access_token'), facebookId + '|mock-fb-secret');
    return Response.json({
      data: {
        app_id: facebookId,
        is_valid: true,
        expires_at: Math.floor(Date.now() / 1000) + 600,
        user_id: fbFixture.subject,
        type: 'USER',
      },
    });
  }
  assert.equal(u.pathname, '/v25.0/me');
  assert.equal(init.headers.Authorization, 'Bearer synthetic-facebook-access-token');
  return Response.json({ id: fbFixture.subject, email: fbFixture.email, name: 'Mẫu Facebook' });
};
const app = express();
app.use(express.json(), cookieParser());
app.use('/api', makeSocialAuthRouter(providerFetch));
app.get('/api/me', async (q, r) => r.json(await readUser(q)));
app.use((e, _q, r, _n) =>
  r.status(e.status ?? (e.name === 'ZodError' ? 400 : 500)).json({ error: e.name }),
);
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
process.env.APP_BASE_URL = origin;
delete process.env.GOOGLE_LOGIN_CLIENT_ID;
delete process.env.GOOGLE_LOGIN_CLIENT_SECRET;
delete process.env.FACEBOOK_LOGIN_APP_ID;
delete process.env.FACEBOOK_LOGIN_APP_SECRET;
const path = '/api/auth/social';
const request = (p, init) => fetch(origin + p, { redirect: 'manual', ...init });
const start = (body, session = '') =>
  request(path + '/start', {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      ...(session ? { Cookie: session } : {}),
    },
    body: JSON.stringify(body),
  });
const stateCookie = (r) =>
  r.headers
    .getSetCookie()
    .find((s) => s.startsWith('tc_social_state='))
    ?.split(';')[0];
const sessionCookie = (r) =>
  r.headers
    .getSetCookie()
    .find((s) => s.startsWith('tc_session='))
    ?.split(';')[0];
async function begin(provider, role, intent, extra = {}, session = '') {
  const r = await start({ provider, role, intent, ...extra }, session);
  assert.equal(r.status, 200, await r.clone().text());
  const url = new URL((await r.json()).url);
  const state = url.searchParams.get('state');
  assert.ok(state && stateCookie(r));
  return { state, cookie: stateCookie(r), provider, nonce: url.searchParams.get('nonce') };
}
async function finish(flow, subject, email, session = '', expected, omitCookie = false) {
  const code = randomUUID();
  fixtureCodes.set(code, { subject, email, nonce: flow.nonce });
  const r = await request(
    path + '/' + flow.provider + '/callback?' + new URLSearchParams({ code, state: flow.state }),
    {
      headers: {
        Cookie: [...(omitCookie ? [] : [flow.cookie]), session].filter(Boolean).join('; '),
      },
    },
  );
  assert.equal(r.status, 303, await r.clone().text());
  assert.equal(r.headers.get('Location'), expected);
  return r;
}
const count = async (address) =>
  (await one('SELECT COUNT(*) n FROM users WHERE Email=?', [address])).n;
try {
  await ensureSocialAuth();
  assert.deepEqual(await (await request(path + '/providers')).json(), {
    google: false,
    facebook: false,
  });
  assert.equal((await start({ provider: 'google', role: 'student', intent: 'login' })).status, 503);
  Object.assign(process.env, {
    GOOGLE_LOGIN_CLIENT_ID: googleId,
    GOOGLE_LOGIN_CLIENT_SECRET: 'mock-google-secret',
    FACEBOOK_LOGIN_APP_ID: facebookId,
    FACEBOOK_LOGIN_APP_SECRET: 'mock-fb-secret',
  });
  assert.deepEqual(await (await request(path + '/providers')).json(), {
    google: true,
    facebook: true,
  });
  assert.equal((await start({ provider: 'google', role: 'admin', intent: 'login' })).status, 400);
  assert.equal(
    (await start({ provider: 'facebook', role: 'admin', intent: 'register' })).status,
    400,
  );
  assert.equal((await request(path + '/connections')).status, 401);

  const loginOnly = await begin('google', 'student', 'login');
  await finish(
    loginOnly,
    'mock-study',
    'mock-study@social42.test',
    '',
    '/login/student?social=no-account',
  );
  assert.equal(await count('mock-study@social42.test'), 0);
  const signup = await begin('google', 'student', 'register', { returnTo: '/courses/7' });
  await finish(
    signup,
    'mock-study',
    'mock-study@social42.test',
    '',
    '/login/student?social=failed',
    true,
  );
  const success = await finish(signup, 'mock-study', 'mock-study@social42.test', '', '/courses/7');
  const studentCookie = sessionCookie(success);
  assert.ok(studentCookie);
  const u = await (await request('/api/me', { headers: { Cookie: studentCookie } })).json();
  assert.equal(u.role, 'student');
  assert.ok(await one('SELECT 1 FROM student_profiles WHERE UserID=?', [u.id]));
  const replay = await finish(
    signup,
    'mock-study',
    'mock-study@social42.test',
    '',
    '/login/student?social=failed',
  );
  assert.equal(sessionCookie(replay), undefined);
  assert.equal(await count('mock-study@social42.test'), 1);
  const wrongRole = await begin('google', 'tutor', 'login');
  const rejected = await finish(
    wrongRole,
    'mock-study',
    'mock-study@social42.test',
    '',
    '/login/tutor?social=role',
  );
  assert.equal(sessionCookie(rejected), undefined);
  const signedIn = await finish(
    await begin('google', 'student', 'login'),
    'mock-study',
    'different@social42.test',
    '',
    '/student',
  );
  assert.ok(sessionCookie(signedIn)); // Identity matches provider subject, not mutable provider email.
  await write('UPDATE users SET IsActive=0,SessionVersion=SessionVersion+1 WHERE UserID=?', [u.id]);
  const locked = await finish(
    await begin('google', 'student', 'login'),
    'mock-study',
    'mock-study@social42.test',
    '',
    '/login/student?social=locked',
  );
  assert.equal(sessionCookie(locked), undefined);
  assert.equal(
    await (await request('/api/me', { headers: { Cookie: studentCookie } })).json(),
    null,
  );

  const facebook = new URL(
    (await (await start({ provider: 'facebook', role: 'tutor', intent: 'register' })).json()).url,
  );
  assert.ok(facebook.pathname.endsWith('/dialog/oauth'));
  const teacher = await finish(
    await begin('facebook', 'tutor', 'register'),
    '31415926',
    'mock-tutor@social42.test',
    '',
    '/tutor',
  );
  const t = await (
    await request('/api/me', { headers: { Cookie: sessionCookie(teacher) } })
  ).json();
  assert.equal(t.role, 'tutor');
  assert.equal(
    (await one('SELECT Status status FROM tutors WHERE UserID=?', [t.id])).status,
    'pending',
  );

  const p = 'Synthetic-Password42!';
  const { insertId: id } = await write(
    "INSERT INTO users (FullName,Email,PasswordHash,Role) VALUES (?,?,?,'student')",
    ['Mẫu email', 'mock-link@social42.test', await passwordHash(p)],
  );
  const userCookie =
    'tc_session=' +
    tokenFor({ id, name: 'Mẫu email', email: 'mock-link@social42.test', role: 'student' });
  const { insertId: adminId } = await write(
    "INSERT INTO users (FullName,Email,PasswordHash,Role) VALUES (?,?,?,'admin')",
    ['Quản trị thử', 'mock-admin@social42.test', await passwordHash(p)],
  );
  const adminCookie =
    'tc_session=' +
    tokenFor({
      id: adminId,
      name: 'Quản trị thử',
      email: 'mock-admin@social42.test',
      role: 'admin',
    });
  assert.equal(
    (await request(path + '/connections', { headers: { Cookie: adminCookie } })).status,
    403,
  );
  assert.equal(
    (await start({ provider: 'google', role: 'student', intent: 'link', password: p }, adminCookie))
      .status,
    403,
  );
  const collision = await finish(
    await begin('google', 'student', 'register'),
    'mock-link',
    'mock-link@social42.test',
    '',
    '/register?role=student&social=collision',
  );
  assert.equal(sessionCookie(collision), undefined);
  assert.equal(
    (
      await start(
        { provider: 'google', role: 'student', intent: 'link', password: 'incorrect' },
        userCookie,
      )
    ).status,
    401,
  );
  await finish(
    await begin('google', 'student', 'link', { password: p }, userCookie),
    'mock-link',
    'unmatched@social42.test',
    userCookie,
    '/student/profile?social=email-mismatch',
  );
  await finish(
    await begin('google', 'student', 'link', { password: p }, userCookie),
    'mock-link',
    'mock-link@social42.test',
    '',
    '/student/profile?social=failed',
  );
  await finish(
    await begin('google', 'student', 'link', { password: p }, userCookie),
    'mock-link',
    'mock-link@social42.test',
    userCookie,
    '/student/profile?social=linked',
  );
  assert.deepEqual(
    await (await request(path + '/connections', { headers: { Cookie: userCookie } })).json(),
    { google: true, facebook: false },
  );
  const linked = await finish(
    await begin('google', 'student', 'login'),
    'mock-link',
    'mock-link@social42.test',
    '',
    '/student',
  );
  assert.equal(
    (await (await request('/api/me', { headers: { Cookie: sessionCookie(linked) } })).json()).id,
    id,
  );
  assert.equal(await count('mock-link@social42.test'), 1);
  console.log(
    'PASS: disabled provider, Google/Facebook mocked identity routes, registration vs login, one-time browser-bound state, preserved roles, suspension, deliberate link only, pending tutor.',
  );
} finally {
  await new Promise((resolve) => server.close(resolve));
  await db.end();
}
