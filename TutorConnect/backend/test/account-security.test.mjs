import test from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'isolated-rfc6238-unit-test-only-not-production';
const { encodeBase32, decodeBase32, totpAt } = await import('../dist/account-security.js');
test('RFC 6238 SHA1 vector and Base32 roundtrip', () => {
  const secret = Buffer.from('12345678901234567890'),
    seed = encodeBase32(secret);
  assert.deepEqual(decodeBase32(seed), secret);
  assert.equal(totpAt(seed, Math.floor(59 / 30), 8), '94287082');
  assert.equal(totpAt(seed, Math.floor(1111111109 / 30), 8), '07081804');
});
