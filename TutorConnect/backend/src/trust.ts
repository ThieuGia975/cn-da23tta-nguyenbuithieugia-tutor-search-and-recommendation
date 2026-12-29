import { displayedStatusSql } from './booking-holds.js';
import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import sharp from 'sharp';
import { z } from 'zod';
import { gate, readUser, cookie } from './auth.js';
import { clean, idSchema } from './catalog.js';
import { db, one, rows, tx, write } from './db.js';
import { reportLimit, submitAccountReport, trackSessionClosing } from './account-moderation.js';
import { getMessages, notify, postMessage } from './bookings.js';
import { HttpError, type User } from './domain.js';
import { deletePrivate, putPrivate, readPrivate } from './private-objects.js';

type Scope = 'direct' | 'booking';
type Thread = { studentId: number; tutorId: number; status?: string; peerId: number };
type Target = { scope: Scope; threadId: number };
type Listener = { userId: number; scope: Scope; threadId: number; send: (event: unknown) => void };
const targetInput = z.object({ scope: z.enum(['direct', 'booking']), threadId: idSchema });
const students = gate('student', 'tutor');
const viewer = (r: Response) => r.locals.user as User;
const target = (q: Request, scope: Scope): Target => ({
  scope,
  threadId: idSchema.parse(q.params.id),
});
const chatMsgLimit = rateLimit({
  windowMs: 60_000,
  limit: 24,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Bạn đã gửi nhiều tin. Hãy thử lại sau.' },
});
const recallLimit = rateLimit({
  windowMs: 60_000,
  limit: 36,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Bạn thu hồi tin quá nhanh. Hãy thử lại sau.' },
});
const fileLimit = rateLimit({
  windowMs: 60_000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Bạn đã gửi nhiều ảnh. Hãy thử lại sau.' },
});
const maxFile = 2 * 1024 * 1024;

export async function ensureTrust() {
  await db.query(`CREATE TABLE IF NOT EXISTS chat_seen (
  Scope ENUM('direct','booking') NOT NULL, ThreadID INT NOT NULL, UserID INT NOT NULL, MessageID INT NOT NULL,
  UpdatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY(Scope,ThreadID,UserID), FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE
 ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await db.query(`CREATE TABLE IF NOT EXISTS private_chat_attachments (
  AttachmentID INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Scope ENUM('direct','booking') NOT NULL,
  ThreadID INT NOT NULL, SenderID INT NOT NULL, FileName VARCHAR(180) NOT NULL, Mime VARCHAR(24) NOT NULL, Bytes INT NOT NULL,
  StoreKey CHAR(64) CHARACTER SET ascii NOT NULL, CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_chat_files_scope(Scope,ThreadID,AttachmentID), KEY idx_chat_files_sender(SenderID,CreatedAt),
  FOREIGN KEY(SenderID) REFERENCES users(UserID) ON DELETE CASCADE
 ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await db.query(`CREATE TABLE IF NOT EXISTS trust_user_reports (
  ReportID INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Scope ENUM('direct','booking') NOT NULL, ThreadID INT NOT NULL,
  ReporterID INT NOT NULL, SubjectID INT NOT NULL,
  Reason ENUM('harassment','spam','off_platform','fraud','other') NOT NULL, Detail VARCHAR(1000) NOT NULL,
  Status ENUM('pending','resolved','dismissed') NOT NULL DEFAULT 'pending', Note VARCHAR(500) NOT NULL DEFAULT '',
  ReviewedBy INT NULL, ReviewedAt TIMESTAMP NULL, CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_trust_queue(Status,ReportID), KEY idx_trust_by_user(ReporterID,CreatedAt),
  FOREIGN KEY(ReporterID) REFERENCES users(UserID) ON DELETE CASCADE,
  FOREIGN KEY(SubjectID) REFERENCES users(UserID) ON DELETE CASCADE,
  FOREIGN KEY(ReviewedBy) REFERENCES users(UserID) ON DELETE SET NULL
 ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  for (const table of [
    'direct_messages',
    'booking_messages',
    'private_chat_attachments',
  ] as const) {
    if (
      !(await one(
        "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME='RecalledAt'",
        [table],
      ))
    ) {
      await db.query(
        `ALTER TABLE \`${table}\` ADD COLUMN RecalledAt DATETIME(3) NULL DEFAULT NULL`,
      );
    }
  }
}
async function threadOf(
  u: User,
  t: Target,
  cx?: Parameters<typeof one>[2],
  lock = true,
): Promise<Thread> {
  const r =
    t.scope === 'direct'
      ? await one<Omit<Thread, 'peerId'>>(
          'SELECT StudentUserID studentId,TutorUserID tutorId FROM conversations WHERE ConvID=?' +
            (cx && lock ? ' FOR UPDATE' : ''),
          [t.threadId],
          cx,
        )
      : await one<Omit<Thread, 'peerId'>>(
          `SELECT r.StudentUserID studentId,t.UserID tutorId,${displayedStatusSql()} status FROM tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID WHERE r.RequestID=?` +
            (cx && lock ? ' FOR UPDATE' : ''),
          [t.threadId],
          cx,
        );
  if (
    !r ||
    !((u.role === 'student' && r.studentId === u.id) || (u.role === 'tutor' && r.tutorId === u.id))
  )
    throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện.');
  return { ...r, peerId: u.role === 'student' ? r.tutorId : r.studentId };
}

export function validateOutbound(text: string) {
  const normalized = text
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/gu, '');
  for (const hit of normalized.matchAll(/(?:\+?\d[\d\s.()\-]{6,27}\d)/gu)) {
    const digits = hit[0].replace(/\D/g, '');
    if (
      /^(?:0[235789]\d{8,9}|84[235789]\d{8,9})$/.test(digits) ||
      (/^\+/.test(hit[0]) && digits.length >= 9 && digits.length <= 15)
    )
      throw new HttpError(
        400,
        'Tin nhắn chứa số điện thoại. Hãy bỏ số và tiếp tục trao đổi trong LearnBridge.',
      );
  }
  const links =
    normalized.match(
      /(?:https?:\/\/|www\.)[^\s<>"']+|(?:[a-z0-9-]+\.)+(?:com|net|org|vn|app|io|me)\/[^\s<>"']+|(?:[\w-]+\.)*(?:momo\.vn|zalopay\.vn|paypal\.me|paypal\.com|payos\.vn|vietqr\.io|vnpay\.vn|stripe\.com|cash\.app)[^\s<>"']*/giu,
    ) || [];
  for (const raw of links) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    } catch {
      continue;
    }
    const host = url.hostname.toLowerCase();
    let pathname = url.pathname.toLowerCase();
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      /* malformed URL segment */
    }
    if (
      /(?:^|\.)(?:momo\.vn|zalopay\.vn|paypal\.me|paypal\.com|payos\.vn|vietqr\.io|vnpay\.vn|stripe\.com|cash\.app)$/.test(
        host,
      ) ||
      /(?:^|\/)(?:pay(?:ment)?s?|checkout|invoice|transfer)(?:\/|$)/i.test(pathname)
    )
      throw new HttpError(
        400,
        'Không gửi liên kết chuyển tiền hoặc thanh toán trong tin nhắn. Hãy dùng mục Thanh toán của LearnBridge.',
      );
  }
  return text;
}

const attendees = new Set<Listener>();
const active = (t: Target, userId: number) =>
  Array.from(attendees).some(
    (l) => l.scope === t.scope && l.threadId === t.threadId && l.userId === userId,
  );
function dispatch(t: Target, event: Record<string, unknown>) {
  for (const l of attendees)
    if (l.scope === t.scope && l.threadId === t.threadId) {
      try {
        l.send({ ...t, ...event });
      } catch {
        /* connection closing */
      }
    }
}
function add(l: Listener) {
  attendees.add(l);
  dispatch(l, { type: 'presence' });
}
function remove(l?: Listener) {
  if (l && attendees.delete(l)) dispatch(l, { type: 'presence' });
}
export function publishChatChange(
  scope: Scope,
  threadId: number,
  type: 'message' | 'seen' | 'attachment' | 'recall' = 'message',
) {
  dispatch({ scope, threadId }, { type });
}
export async function markChatSeen(u: User, scope: Scope, threadId: number, messageId: number) {
  if (!messageId) return;
  const insert = await write(
    'INSERT IGNORE INTO chat_seen (Scope,ThreadID,UserID,MessageID) VALUES (?,?,?,?)',
    [scope, threadId, u.id, messageId],
  );
  if (insert.affectedRows) {
    publishChatChange(scope, threadId, 'seen');
    return;
  }
  const update = await write(
    'UPDATE chat_seen SET MessageID=? WHERE Scope=? AND ThreadID=? AND UserID=? AND MessageID<?',
    [messageId, scope, threadId, u.id, messageId],
  );
  if (update.affectedRows) publishChatChange(scope, threadId, 'seen');
}
async function chatStatus(u: User, t: Target) {
  const c = await threadOf(u, t);
  const seen = await one(
    'SELECT MessageID id FROM chat_seen WHERE Scope=? AND ThreadID=? AND UserID=?',
    [t.scope, t.threadId, c.peerId],
  );
  return { online: active(t, c.peerId), seenId: Number(seen?.id || 0) };
}
const dataInput = z.object({
  name: z.string().trim().min(1).max(180),
  mime: z.enum(['image/png', 'image/jpeg']),
  data: z
    .string()
    .min(10)
    .max(Math.ceil(maxFile / 3) * 4 + 8),
});
function imageBytes(data: string) {
  if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
    throw new HttpError(400, 'Dữ liệu ảnh không hợp lệ.');
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.length > maxFile || bytes.toString('base64') !== data)
    throw new HttpError(400, 'Chỉ nhận ảnh PNG/JPG hợp lệ, tối đa 2 MB.');
  return bytes;
}
function safeName(raw: string, extension: string) {
  const normalized = raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} ._-]/gu, '-')
    .replace(/\.[^.]+$/u, '')
    .trim()
    .replace(/^[.]+/u, '')
    .slice(0, 155);
  return (normalized || 'anh-dinh-kem') + extension;
}
async function canonicalImage(raw: Buffer, mime: 'image/png' | 'image/jpeg') {
  try {
    const pipeline = sharp(raw, {
      limitInputPixels: 8_000_000,
      failOn: 'warning',
      animated: false,
    });
    const info = await pipeline.metadata();
    if (
      info.format !== (mime === 'image/png' ? 'png' : 'jpeg') ||
      !info.width ||
      !info.height ||
      (info.pages || 1) > 1
    )
      throw Error('format');
    const body = await (
      mime === 'image/png' ? pipeline.png({ compressionLevel: 6 }) : pipeline.jpeg({ quality: 85 })
    ).toBuffer();
    if (body.length > maxFile) throw Error('size');
    return body;
  } catch {
    throw new HttpError(
      400,
      'Không đọc được ảnh, hoặc ảnh quá lớn. Dùng ảnh PNG/JPG tối đa 2 MB và 8 megapixel.',
    );
  }
}
const fileDto = `AttachmentID id,SenderID senderId,
 IF(RecalledAt IS NULL,FileName,NULL) name,IF(RecalledAt IS NULL,Mime,NULL) mime,
 IF(RecalledAt IS NULL,Bytes,NULL) bytes,RecalledAt IS NOT NULL recalled,CreatedAt createdAt`;
async function upload(u: User, t: Target, raw: unknown) {
  await threadOf(u, t);
  const p = dataInput.parse(raw),
    name = safeName(validateOutbound(p.name), p.mime === 'image/png' ? '.png' : '.jpg'),
    bytes = await canonicalImage(imageBytes(p.data), p.mime);
  const key = await putPrivate('attachment', bytes);
  let result;
  try {
    result = await tx(async (cx) => {
      const c = await threadOf(u, t, cx);
      if (c.status && !['pending', 'accepted', 'completed'].includes(c.status))
        throw new HttpError(409, 'Cuộc trò chuyện đã đóng.');
      await one('SELECT UserID FROM users WHERE UserID=? FOR UPDATE', [u.id], cx);
      if (
        (
          await one(
            'SELECT COUNT(*) n FROM private_chat_attachments WHERE SenderID=? AND CreatedAt>=NOW()-INTERVAL 1 DAY',
            [u.id],
            cx,
          )
        )?.n >= 20
      )
        throw new HttpError(409, 'Mỗi tài khoản gửi tối đa 20 ảnh trong 24 giờ.');
      if (
        (
          await one(
            'SELECT COUNT(*) n FROM private_chat_attachments WHERE Scope=? AND ThreadID=?',
            [t.scope, t.threadId],
            cx,
          )
        )?.n >= 75
      )
        throw new HttpError(409, 'Cuộc trò chuyện đã đạt giới hạn 75 ảnh.');
      const insert = await write(
        'INSERT INTO private_chat_attachments (Scope,ThreadID,SenderID,FileName,Mime,Bytes,StoreKey) VALUES (?,?,?,?,?,?,?)',
        [t.scope, t.threadId, u.id, name, p.mime, bytes.length, key],
        cx,
      );
      if (t.scope === 'direct')
        await write(
          'UPDATE conversations SET LastMessageAt=CURRENT_TIMESTAMP WHERE ConvID=?',
          [t.threadId],
          cx,
        );
      await notify(
        cx,
        c.peerId,
        t.scope === 'booking' ? t.threadId : null,
        'Có ảnh đính kèm mới trong cuộc trò chuyện.',
        t.scope === 'booking' ? 'message' : 'dm',
        t.scope === 'direct' ? t.threadId : null,
      );
      return one(
        'SELECT ' + fileDto + ' FROM private_chat_attachments WHERE AttachmentID=?',
        [insert.insertId],
        cx,
      );
    });
  } catch (e) {
    await deletePrivate('attachment', key).catch(() => {});
    throw e;
  }
  publishChatChange(t.scope, t.threadId, 'attachment');
  return result;
}
async function files(u: User, t: Target) {
  await threadOf(u, t);
  return (
    await rows(
      'SELECT ' +
        fileDto +
        ' FROM private_chat_attachments WHERE Scope=? AND ThreadID=? ORDER BY AttachmentID DESC LIMIT 75',
      [t.scope, t.threadId],
    )
  ).reverse();
}
async function download(u: User, t: Target, id: number, res: Response) {
  await threadOf(u, t);
  const x = await one(
    'SELECT FileName name,Mime mime,Bytes bytes,StoreKey storeKey FROM private_chat_attachments WHERE Scope=? AND ThreadID=? AND AttachmentID=? AND RecalledAt IS NULL',
    [t.scope, t.threadId, id],
  );
  if (!x) throw new HttpError(404, 'Không tìm thấy ảnh đính kèm.');
  const data = await readPrivate('attachment', x.storeKey).catch(() => null);
  if (!data || data.length !== x.bytes) throw new HttpError(404, 'Ảnh đính kèm không đọc được.');
  res
    .set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="anh-dinh-kem.${x.mime === 'image/png' ? 'png' : 'jpg'}"; filename*=UTF-8''${encodeURIComponent(x.name)}`,
    })
    .send(data);
}
type RecallRow = { recalled: number };
async function recallText(u: User, t: Target, msgId: number) {
  const changed = await tx(async (cx) => {
    await threadOf(u, t, cx);
    const m =
      t.scope === 'direct'
        ? { table: 'direct_messages', thread: 'ConvID', message: 'MsgID' }
        : { table: 'booking_messages', thread: 'RequestID', message: 'MessageID' };
    const where = `${m.thread}=? AND ${m.message}=? AND SenderID=?`;
    const args = [t.threadId, msgId, u.id];
    const existing = await one<RecallRow>(
      `SELECT RecalledAt IS NOT NULL recalled FROM ${m.table} WHERE ${where} FOR UPDATE`,
      args,
      cx,
    );
    if (!existing) throw new HttpError(404, 'Không tìm thấy tin nhắn bạn đã gửi.');
    if (existing.recalled) return false;
    // Keep evidence only for an exact pre-existing report. Hold the message row
    // until the transaction commits, so a concurrent report is ordered against recall.
    const reported = await one(
      'SELECT ReportID FROM trust_user_reports WHERE Scope=? AND ThreadID=? AND MessageID=? AND SubjectID=? LIMIT 1 FOR UPDATE',
      [t.scope, t.threadId, msgId, u.id],
      cx,
    );
    await write(
      `UPDATE ${m.table} SET RecalledAt=UTC_TIMESTAMP(3)${reported ? '' : ",Body=''"} WHERE ${where}`,
      args,
      cx,
    );
    return true;
  });
  if (changed) publishChatChange(t.scope, t.threadId, 'recall');
}
async function recallFile(u: User, t: Target, fileId: number) {
  const result = await tx(async (cx) => {
    await threadOf(u, t, cx);
    const args = [t.scope, t.threadId, fileId, u.id];
    const base = ' WHERE Scope=? AND ThreadID=? AND AttachmentID=? AND SenderID=?';
    const row = await one<RecallRow & { storeKey: string }>(
      'SELECT RecalledAt IS NOT NULL recalled,StoreKey storeKey FROM private_chat_attachments' +
        base +
        ' FOR UPDATE',
      args,
      cx,
    );
    if (!row) throw new HttpError(404, 'Không tìm thấy ảnh bạn đã gửi.');
    if (!row.recalled)
      await write(
        "UPDATE private_chat_attachments SET RecalledAt=UTC_TIMESTAMP(3),FileName=''" + base,
        args,
        cx,
      );
    return row;
  });
  // Authorization is already revoked in DB, even if object cleanup must be retried.
  if (!result.recalled) publishChatChange(t.scope, t.threadId, 'recall');
  await deletePrivate('attachment', result.storeKey).catch(() => {});
}
export const trustRouter = Router();
for (const [prefix, scope] of [
  ['conversations', 'direct'],
  ['bookings', 'booking'],
] as const) {
  trustRouter.get('/' + prefix + '/:id/attachments', students, async (q, r) => {
    r.json(await files(viewer(r), target(q, scope)));
  });
  trustRouter.post('/' + prefix + '/:id/attachments', students, fileLimit, async (q, r) => {
    r.status(201).json(await upload(viewer(r), target(q, scope), q.body));
  });
  trustRouter.get('/' + prefix + '/:id/attachments/:fileId', students, async (q, r) => {
    await download(viewer(r), target(q, scope), idSchema.parse(q.params.fileId), r);
  });
  trustRouter.post(
    '/' + prefix + '/:id/messages/:messageId/recall',
    students,
    recallLimit,
    async (q, r) => {
      await recallText(viewer(r), target(q, scope), idSchema.parse(q.params.messageId));
      r.json({ ok: true });
    },
  );
  trustRouter.post(
    '/' + prefix + '/:id/attachments/:fileId/recall',
    students,
    recallLimit,
    async (q, r) => {
      await recallFile(viewer(r), target(q, scope), idSchema.parse(q.params.fileId));
      r.json({ ok: true });
    },
  );
  trustRouter.get('/' + prefix + '/:id/chat-status', students, async (q, r) => {
    r.json(await chatStatus(viewer(r), target(q, scope)));
  });
  trustRouter.post('/' + prefix + '/:id/report', students, reportLimit, async (q, r) => {
    const u = viewer(r),
      t = target(q, scope);
    r.status(201).json(
      await submitAccountReport(u, q.body, async (cx) => ({
        ...t,
        subjectId: (await threadOf(u, t, cx, false)).peerId,
      })),
    );
  });
  trustRouter.get('/' + prefix + '/:id/live', students, async (q, r) => {
    const u = viewer(r),
      t = target(q, scope);
    await threadOf(u, t);
    if (Array.from(attendees).filter((l) => l.userId === u.id).length >= 8)
      throw new HttpError(429, 'Bạn đã mở quá nhiều kết nối tin nhắn.');
    r.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    });
    r.flushHeaders();
    const listener: Listener = {
      ...t,
      userId: u.id,
      send: (event) => r.write('data: ' + JSON.stringify(event) + '\n\n'),
    };
    listener.send({ type: 'connected' });
    add(listener);
    const beat = setInterval(() => {
      void readUser(q)
        .then((u) => {
          if (!u) {
            r.end();
            return;
          }
          r.write(': heartbeat\n\n');
        })
        .catch(() => r.end());
    }, 25_000);
    beat.unref();
    const untrack = trackSessionClosing(u.id, () => r.end());
    r.once('close', () => {
      untrack();
      clearInterval(beat);
      remove(listener);
    });
    if (!(await readUser(q))) r.end();
  });
}
trustRouter.get('/bookings/:id/messages', students, async (q, r) => {
  const u = viewer(r),
    t = target(q, 'booking'),
    items = await getMessages(u, t.threadId);
  await markChatSeen(u, t.scope, t.threadId, Number(items.at(-1)?.id || 0));
  r.json(items);
});
trustRouter.post('/bookings/:id/messages', students, chatMsgLimit, async (q, r) => {
  const u = viewer(r),
    t = target(q, 'booking'),
    p = z.object({ text: clean(2000).min(1) }).parse(q.body);
  const message = await postMessage(u, t.threadId, { text: validateOutbound(p.text) });
  publishChatChange(t.scope, t.threadId);
  r.status(201).json(message);
});
function upgradeOrigin(req: IncomingMessage) {
  const origin = req.headers.origin,
    host = req.headers.host;
  if (typeof origin !== 'string' || !host || req.headers['sec-fetch-site'] === 'cross-site')
    return false;
  try {
    const u = new URL(origin);
    if (
      !/^(?:http|https):$/.test(u.protocol) ||
      u.username ||
      u.password ||
      u.pathname !== '/' ||
      u.search ||
      u.hash
    )
      return false;
    const allowed = new Set(
      (process.env.APP_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );
    try {
      allowed.add(new URL(process.env.APP_BASE_URL || '').origin);
    } catch {
      /* optional */
    }
    return u.host === host || allowed.has(u.origin);
  } catch {
    return false;
  }
}
function upgradeUser(req: IncomingMessage) {
  const token = (req.headers.cookie || '')
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookie + '='))
    ?.slice(cookie.length + 1);
  return readUser({ cookies: { [cookie]: token } } as unknown as Request);
}
function reject(ws: Duplex, status = '401 Unauthorized') {
  if (!ws.destroyed)
    ws.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
}
export function attachChatRealtime(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const socketCounts = new Map<number, number>();
  server.on('upgrade', (req, socket, head) => {
    let path = '';
    try {
      path = new URL(req.url || '/', 'http://local').pathname;
    } catch {
      /* invalid URL */
    }
    if (path !== '/api/chat/ws') {
      reject(socket, '404 Not Found');
      return;
    }
    if (!upgradeOrigin(req)) {
      reject(socket, '403 Forbidden');
      return;
    }
    socket.on('error', () => socket.destroy());
    void upgradeUser(req)
      .then((u) => {
        if (!u || u.role === 'admin') {
          reject(socket);
          return;
        }
        if ((socketCounts.get(u.id) || 0) >= 8) {
          reject(socket, '429 Too Many Requests');
          return;
        }
        if (socket.destroyed) return;
        wss.handleUpgrade(req, socket, head, (ws) => connect(ws, req, u));
      })
      .catch(() => reject(socket, '503 Service Unavailable'));
  });
  function connect(ws: WebSocket, req: IncomingMessage, u: User) {
    let tracked: Listener | undefined,
      alive = true,
      revision = 0,
      windowStart = Date.now(),
      count = 0;
    socketCounts.set(u.id, (socketCounts.get(u.id) || 0) + 1);
    const send = (event: unknown) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event));
    };
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => {
      alive = true;
    });
    ws.on('message', (data, binary) => {
      if (binary) {
        ws.close(1003, 'JSON only');
        return;
      }
      if (Date.now() - windowStart > 60_000) {
        windowStart = Date.now();
        count = 0;
      }
      if (++count > 20) {
        ws.close(1008, 'Too many updates');
        return;
      }
      let t: Target;
      try {
        const p = JSON.parse(data.toString());
        if (p.type !== 'subscribe') throw Error('event');
        t = targetInput.parse(p);
      } catch {
        send({ type: 'error', message: 'Yêu cầu kết nối không hợp lệ.' });
        return;
      }
      const mine = ++revision;
      void threadOf(u, t)
        .then(() => {
          if (mine !== revision || ws.readyState !== WebSocket.OPEN) return;
          remove(tracked);
          tracked = { ...t, userId: u.id, send };
          add(tracked);
          send({ type: 'connected', ...t });
        })
        .catch(() => send({ type: 'error', message: 'Không tìm thấy cuộc trò chuyện.' }));
    });
    const heartbeat = setInterval(() => {
      if (!alive) {
        ws.terminate();
        return;
      }
      alive = false;
      ws.ping();
      void upgradeUser(req)
        .then((current) => {
          if (!current || current.id !== u.id || current.role !== u.role)
            ws.close(1008, 'Session expired');
        })
        .catch(() => ws.terminate());
    }, 25_000);
    heartbeat.unref();
    const untrack = trackSessionClosing(u.id, () => {
      remove(tracked);
      ws.terminate();
    });
    void upgradeUser(req)
      .then((current) => {
        if (!current || current.id !== u.id) ws.terminate();
      })
      .catch(() => ws.terminate());
    ws.once('close', () => {
      untrack();
      clearInterval(heartbeat);
      remove(tracked);
      const c = (socketCounts.get(u.id) || 1) - 1;
      if (c) socketCounts.set(u.id, c);
      else socketCounts.delete(u.id);
    });
  }
  return wss;
}
