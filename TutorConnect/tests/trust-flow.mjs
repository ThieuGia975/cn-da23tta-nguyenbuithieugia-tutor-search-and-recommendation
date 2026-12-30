import { fixtureLogin } from './fixture-login-path.mjs';
// Real API smoke for an isolated TutorConnect demo database. Run only with demo seed credentials.
// TC_URL=http://127.0.0.1:8080 node tests/trust-flow.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = requireFromBackend();
const { WebSocket } = require('ws');
const sharp = require('sharp');
const base = process.env.TC_URL || 'http://127.0.0.1:8080';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function requireFromBackend() {
  return createRequire(new URL('../backend/package.json', import.meta.url));
}
async function run(path, cookie, method = 'GET', body) {
  return fetch(
    base +
      (path === '/login/admin' || String(cookie || '').startsWith('tc_admin_session=')
        ? '/admin-api'
        : '/api') +
      path,
    {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
}
async function okay(path, cookie, method, body) {
  const r = await run(path, cookie, method, body);
  assert(r.ok, path + ' → ' + r.status + ' ' + (r.ok ? '' : await r.text()));
  return r.json();
}
async function login(email) {
  const r = await run(fixtureLogin(email), null, 'POST', { email, password: 'password' });
  assert(r.ok, 'demo login ' + email + ' ' + r.status);
  const cookie = r.headers.get('set-cookie').split(';')[0],
    u = await r.json();
  return { cookie, u };
}
async function websocket(cookie, scope, threadId) {
  const ws = new WebSocket(base.replace(/^http/, 'ws') + '/api/chat/ws', {
    headers: { Origin: new URL(base).origin, cookie },
  });
  const queue = [];
  ws.on('message', (data) => queue.push(JSON.parse(data.toString())));
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  ws.send(JSON.stringify({ type: 'subscribe', scope, threadId }));
  async function next(type) {
    for (let i = 0; i < 60; i++) {
      const index = queue.findIndex((x) => x.type === type);
      if (index >= 0) return queue.splice(index, 1)[0];
      await wait(30);
    }
    throw Error('Không nhận được sự kiện ' + type);
  }
  await next('connected');
  return { ws, next };
}
async function readSse(cookie, path) {
  const ctl = new AbortController();
  const r = await fetch(
    base +
      (path === '/login/admin' || String(cookie || '').startsWith('tc_admin_session=')
        ? '/admin-api'
        : '/api') +
      path,
    { headers: { cookie }, signal: ctl.signal },
  );
  assert.equal(r.headers.get('content-type')?.split(';')[0], 'text/event-stream');
  const reader = r.body.getReader();
  let buffer = '';
  async function next(type) {
    while (true) {
      const parts = buffer.split('\n\n');
      if (parts.length > 1) {
        buffer = parts.pop();
        for (let i = 0; i < parts.length; i++) {
          const m = parts[i].match(/^data: (.+)$/m);
          if (m && JSON.parse(m[1]).type === type) {
            buffer = parts
              .slice(i + 1)
              .concat(buffer)
              .join('\n\n');
            return JSON.parse(m[1]);
          }
        }
      }
      const read = await Promise.race([
        reader.read(),
        wait(3000).then(() => {
          throw Error('SSE timeout ' + type);
        }),
      ]);
      if (read.done) throw Error('SSE đã đóng');
      buffer += Buffer.from(read.value).toString('utf8');
    }
  }
  await next('connected');
  return { next, close: () => ctl.abort() };
}
const stu = await login('lananh@giasu.local'),
  pro = await login('triet@giasu.local'),
  other = await login('huy@giasu.local'),
  admin = await login('admin@giasu.local');
const direct = await okay('/conversations', stu.cookie, 'POST', { tutorId: 1 });
const path = '/conversations/' + direct.id;
const a = await websocket(stu.cookie, 'direct', direct.id),
  b = await websocket(pro.cookie, 'direct', direct.id);
const status = await okay(path + '/chat-status', stu.cookie);
assert(status.online);
const sse = await readSse(pro.cookie, path + '/live');
try {
  assert.equal(
    (
      await run(path + '/messages', stu.cookie, 'POST', {
        text: 'Số liên hệ kiểm thử 0900 000 000',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await run(path + '/messages', stu.cookie, 'POST', {
        text: 'Liên kết kiểm thử https://example.com/checkout',
      })
    ).status,
    400,
  );
  const m = await okay(path + '/messages', stu.cookie, 'POST', {
    text: 'Buổi học dùng tài liệu nào ạ?',
  });
  await b.next('message');
  await sse.next('message');
  const conversation = await okay(path, pro.cookie);
  assert(conversation.items.some((x) => x.id === m.id));
  await a.next('seen');
  assert.equal((await okay(path + '/chat-status', stu.cookie)).seenId, m.id);
  const image = await sharp({ create: { width: 8, height: 9, channels: 3, background: '#1156cf' } })
    .png()
    .toBuffer();
  const file = await okay(path + '/attachments', pro.cookie, 'POST', {
    name: 'hinh-minh-hoa.png',
    mime: 'image/png',
    data: image.toString('base64'),
  });
  await a.next('attachment');
  await sse.next('attachment');
  const data = await run(path + '/attachments/' + file.id, stu.cookie);
  assert.equal(data.status, 200);
  assert.match(data.headers.get('content-disposition'), /^attachment/);
  assert.equal(data.headers.get('x-content-type-options'), 'nosniff');
  const info = await sharp(Buffer.from(await data.arrayBuffer())).metadata();
  assert.equal(info.format, 'png');
  assert.equal(info.width, 8);
  assert.equal((await run(path + '/attachments/' + file.id, other.cookie)).status, 404);
  assert.equal((await run(path + '/attachments/' + file.id, admin.cookie)).status, 403);
  const report = await okay(path + '/report', stu.cookie, 'POST', {
    reason: 'spam',
    detail: 'Dữ liệu tổng hợp để kiểm tra chức năng báo cáo.',
  });
  assert.equal((await run('/admin/trust', stu.cookie)).status, 403);
  const reportList = await okay('/admin/trust?status=pending', admin.cookie),
    r = reportList.find((x) => x.id === report.id);
  assert.equal(r.subjectId, pro.u.id);
  assert(!Object.hasOwn(r, 'messages'));
  assert(!Object.hasOwn(r, 'attachment'));
  await okay('/admin/trust/' + r.id, admin.cookie, 'PATCH', {
    status: 'resolved',
    note: 'Báo cáo minh họa đã được kiểm thử.',
  });
  assert(
    (await okay('/admin/trust?status=resolved', admin.cookie)).some((x) => x.id === report.id),
  );
  const booking = (await okay('/bookings', stu.cookie)).find(
    (x) => x.tutorId === 1 && ['pending', 'accepted', 'completed'].includes(x.status),
  );
  if (booking) {
    const bookingPath = '/bookings/' + booking.id;
    await okay(bookingPath + '/messages', stu.cookie, 'POST', {
      text: 'Kiểm thử tin nhắn theo lịch học.',
    });
    assert(
      (await okay(bookingPath + '/messages', pro.cookie)).some(
        (x) => x.text === 'Kiểm thử tin nhắn theo lịch học.',
      ),
    );
    const f2 = await okay(bookingPath + '/attachments', stu.cookie, 'POST', {
      name: 'tai-lieu.png',
      mime: 'image/png',
      data: image.toString('base64'),
    });
    assert.equal((await run(bookingPath + '/attachments/' + f2.id, pro.cookie)).status, 200);
    assert.equal((await run(path + '/attachments/' + f2.id, pro.cookie)).status, 404);
  }
  console.log(
    'Trust smoke: WebSocket presence/message/seen, SSE fallback, safe attachment, scope privacy, report moderation' +
      (booking ? ', booking chat' : '') +
      '.',
  );
} finally {
  sse.close();
  a.ws.close();
  b.ws.close();
}
