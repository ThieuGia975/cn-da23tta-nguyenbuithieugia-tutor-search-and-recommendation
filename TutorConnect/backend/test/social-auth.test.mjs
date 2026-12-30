import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import jwt from 'jsonwebtoken';
process.env.JWT_SECRET ||= 'social-auth-isolated-unit-tests-not-production';
const { trustedSocialOrigin, socialReturnTo, socialAuthorizationUrl, readSocialIdentity } =
  await import('../dist/social-auth.js');

const setting = {
  provider: 'google',
  origin: 'http://localhost:8080',
  clientId: 'localtest.apps.googleusercontent.com',
  clientSecret: 'local-test',
  version: 'v25.0',
};
const flow = {
  role: 'student',
  intent: 'login',
  nonce: 'test-nonce',
  verifier: 'selected-unique-verifier',
};
test('social origin and post-auth paths stay in the intended application', () => {
  assert.equal(trustedSocialOrigin('http://localhost:8080/'), 'http://localhost:8080');
  assert.equal(trustedSocialOrigin('https://tutor.test/'), 'https://tutor.test');
  for (const x of [
    '',
    'http://outside.test',
    'https://tutor.test/path',
    'https://u:p@tutor.test',
    'https://tutor.test?x=1',
  ])
    assert.equal(trustedSocialOrigin(x), null);
  assert.equal(socialReturnTo('/tutors/1?subject=2#dat-lich'), '/tutors/1?subject=2#dat-lich');
  for (const x of [
    '/admin',
    '//outside.test',
    'https://outside.test',
    '/tutors/7?x=\\',
    '/courses/7#other',
  ])
    assert.equal(socialReturnTo(x), null);
});
test('Google authorization requests only sign-in scopes and PKCE; Facebook requests identity scope only', () => {
  const google = new URL(
    socialAuthorizationUrl(setting, 'private-state', flow.verifier, flow.nonce),
  );
  assert.equal(google.origin, 'https://accounts.google.com');
  assert.equal(google.searchParams.get('scope'), 'openid email profile');
  assert.equal(google.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(google.searchParams.get('nonce'), flow.nonce);
  assert.equal(google.searchParams.get('client_secret'), null);
  assert.equal(
    google.searchParams.get('redirect_uri'),
    'http://localhost:8080/api/auth/social/google/callback',
  );
  const fb = new URL(
    socialAuthorizationUrl({ ...setting, provider: 'facebook' }, 'private-state', null, null),
  );
  assert.equal(fb.origin, 'https://www.facebook.com');
  assert.equal(fb.pathname, '/v25.0/dialog/oauth');
  assert.equal(fb.searchParams.get('scope'), 'email,public_profile');
  assert.equal(
    fb.searchParams.get('redirect_uri'),
    'http://localhost:8080/api/auth/social/facebook/callback',
  );
  assert.equal(fb.searchParams.get('client_secret'), null);
});
test('Google identity follows a verified signed token and requires the expected client and nonce', async () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = 'signed-google-unit-fixture';
  const jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' };
  const fixture = (overrides = {}) =>
    jwt.sign(
      {
        sub: 'google-test-subject',
        aud: setting.clientId,
        iss: 'https://accounts.google.com',
        nonce: flow.nonce,
        email: 'Example@Test.Example',
        email_verified: true,
        name: 'Synthetic account',
        ...overrides,
      },
      keys.privateKey,
      { algorithm: 'RS256', keyid: kid, expiresIn: 120 },
    );
  const fetchMock = (token) => async (url, req) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      assert.equal(req.body.get('grant_type'), 'authorization_code');
      assert.equal(req.body.get('code_verifier'), flow.verifier);
      assert.equal(
        req.body.get('redirect_uri'),
        'http://localhost:8080/api/auth/social/google/callback',
      );
      return Response.json({ id_token: token });
    }
    assert.equal(url, 'https://www.googleapis.com/oauth2/v3/certs');
    return Response.json({ keys: [jwk] });
  };
  assert.deepEqual(await readSocialIdentity(setting, 'fixture-code', flow, fetchMock(fixture())), {
    subject: 'google-test-subject',
    email: 'example@test.example',
    name: 'Synthetic account',
  });
  const unverified = await readSocialIdentity(
    setting,
    'fixture-code',
    flow,
    fetchMock(fixture({ email_verified: false })),
  );
  assert.equal(unverified.email, undefined);
  await assert.rejects(() =>
    readSocialIdentity(
      setting,
      'fixture-code',
      flow,
      fetchMock(fixture({ nonce: 'different-nonce' })),
    ),
  );
  await assert.rejects(() =>
    readSocialIdentity(
      setting,
      'fixture-code',
      flow,
      fetchMock(fixture({ aud: 'another-configured-client' })),
    ),
  );
});
test('Facebook requires a valid app-scoped account, then requests only id/email/name', async () => {
  const s = { ...setting, provider: 'facebook', clientId: '123456', origin: 'https://tutor.test' };
  const fetchMock =
    (different = false) =>
    async (url, req) => {
      const u = new URL(url);
      assert.equal(u.origin, 'https://graph.facebook.com');
      if (u.pathname.endsWith('/oauth/access_token'))
        return Response.json({ access_token: 'test-token' });
      if (u.pathname.endsWith('/debug_token')) {
        assert.equal(u.searchParams.get('access_token'), '123456|local-test');
        assert.equal(u.searchParams.get('input_token'), 'test-token');
        return Response.json({
          data: {
            is_valid: true,
            app_id: different ? '789' : s.clientId,
            type: 'USER',
            user_id: '883111',
            expires_at: Math.floor(Date.now() / 1000) + 60,
          },
        });
      }
      assert.equal(u.pathname, '/v25.0/me');
      assert.equal(u.searchParams.get('fields'), 'id,name,email');
      assert.equal(u.searchParams.get('appsecret_proof').length, 64);
      assert.equal(req.headers.Authorization, 'Bearer test-token');
      return Response.json({
        id: '883111',
        name: 'Synthetic account',
        email: 'example@test.example',
      });
    };
  assert.deepEqual(await readSocialIdentity(s, 'fixture-code', flow, fetchMock()), {
    subject: '883111',
    email: 'example@test.example',
    name: 'Synthetic account',
  });
  await assert.rejects(() => readSocialIdentity(s, 'fixture-code', flow, fetchMock(true)));
});
