import assert from 'node:assert/strict';
const url = new URL(process.env.TC_URL);
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.match(process.env.DB_NAME || '', /^tc23_\d+_\d+$/);
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname === '/');
async function request(path, options = {}, expected = 200) {
  const r = await fetch(url.origin + path, options);
  const json = await r.json();
  assert.equal(r.status, expected, JSON.stringify({ path, status: r.status, json }));
  return {
    json,
    cookie: r.headers
      .getSetCookie()
      .find((x) => x.startsWith('tc_session='))
      ?.split(';')[0],
  };
}
const login = await request('/api/login/student', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'huy@giasu.local', password: 'password' }),
});
const headers = { 'Content-Type': 'application/json', Cookie: login.cookie };
const pref = '/api/preferences/recommendations';
const before = (await request(pref, { headers })).json;
const change = {
  method: 'PUT',
  body: JSON.stringify({ focus: 'ielts', historyEnabled: true, collaborativeEnabled: true }),
};
await request(
  pref,
  {
    ...change,
    headers: { ...headers, Origin: 'https://external.invalid', 'Sec-Fetch-Site': 'cross-site' },
  },
  403,
);
await request(
  pref,
  { ...change, headers: { ...headers, Origin: 'https://external.invalid' } },
  403,
);
assert.deepEqual((await request(pref, { headers })).json, before);
console.log('PASS CSRF: cross-site and foreign origin writes refused, preferences unchanged');
const q = "' OR 1=1 --";
assert.equal((await request('/api/tutors?q=' + encodeURIComponent(q))).json.total, 0);
await request('/api/tutors/' + encodeURIComponent(q), {}, 400);
const normal = (await request('/api/tutors?subjectId=1')).json;
assert.ok(normal.total > 0);
console.log(
  'PASS SQL metacharacters: treated as literal search; invalid numeric ID refused; normal query works',
);
await request('/admin-api/me', { headers }, 200).then((r) => assert.equal(r.json, null));
await request('/admin-api/admin/users', { headers }, 401);
await request('/api/learning-progress', {}, 401);
console.log('PASS scope: student cookie cannot access admin; anonymous learning progress denied');
