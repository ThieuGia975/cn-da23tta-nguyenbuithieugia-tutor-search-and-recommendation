import { z } from 'zod';
import { one, rows, tx, write } from './db.js';
import { HttpError, type User } from './domain.js';
import { clean, idSchema } from './catalog.js';
import { notify } from './bookings.js';
import { markChatSeen, publishChatChange, validateOutbound } from './trust.js';
// Nhắn tin trực tiếp học sinh ↔ gia sư trước khi đặt lịch. Chỉ hai bên được đọc; quản trị viên không đọc nội dung.
async function conv(u: User, id: number, cx?: any) {
  const c = await one(
    'SELECT c.ConvID id,c.StudentUserID studentId,c.TutorUserID tutorId FROM conversations c WHERE c.ConvID=?' +
      (cx ? ' FOR UPDATE' : ''),
    [id],
    cx,
  );
  if (
    !c ||
    !((u.role === 'student' && c.studentId === u.id) || (u.role === 'tutor' && c.tutorId === u.id))
  )
    throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện.');
  return c;
}
export async function startConversation(u: User, raw: unknown) {
  const { tutorId } = z.object({ tutorId: idSchema }).parse(raw);
  const t = await one(
    "SELECT t.UserID id FROM tutors t JOIN users x ON x.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND x.IsActive=1",
    [tutorId],
  );
  if (!t) throw new HttpError(404, 'Không tìm thấy gia sư đang hoạt động.');
  await write('INSERT IGNORE INTO conversations (StudentUserID,TutorUserID) VALUES (?,?)', [
    u.id,
    t.id,
  ]);
  const c = await one(
    'SELECT ConvID id FROM conversations WHERE StudentUserID=? AND TutorUserID=?',
    [u.id, t.id],
  );
  return { id: c!.id };
}
export async function listConversations(u: User) {
  const mine = u.role === 'student' ? 'c.StudentUserID' : 'c.TutorUserID',
    other = u.role === 'student' ? 'c.TutorUserID' : 'c.StudentUserID';
  const items = await rows(
    `SELECT c.ConvID id,o.UserID otherId,o.FullName otherName,t.TutorID otherTutorId,c.LastMessageAt lastAt,
  (SELECT IF(m.RecalledAt IS NULL,m.Body,'Tin nhắn đã được thu hồi') FROM direct_messages m WHERE m.ConvID=c.ConvID ORDER BY MsgID DESC LIMIT 1) lastText,
  (SELECT COUNT(*) FROM direct_messages m WHERE m.ConvID=c.ConvID AND m.SenderID<>? AND m.ReadAt IS NULL AND m.RecalledAt IS NULL) unread
  FROM conversations c JOIN users o ON o.UserID=${other} LEFT JOIN tutors t ON t.UserID=o.UserID WHERE ${mine}=? AND o.IsActive=1 ORDER BY COALESCE(c.LastMessageAt,c.CreatedAt) DESC LIMIT 100`,
    [u.id, u.id],
  );
  return items.map((x) => ({
    ...x,
    unread: Number(x.unread),
    otherTutorId: u.role === 'student' ? x.otherTutorId : null,
  }));
}
export async function readConversation(u: User, id: number) {
  const c = await conv(u, id);
  await write(
    'UPDATE direct_messages SET ReadAt=CURRENT_TIMESTAMP WHERE ConvID=? AND SenderID<>? AND ReadAt IS NULL',
    [id, u.id],
  );
  await write("UPDATE notifications SET IsRead=1 WHERE UserID=? AND Kind='dm' AND Ref=?", [
    u.id,
    id,
  ]);
  const items = (
    await rows(
      'SELECT m.MsgID id,m.SenderID senderId,x.FullName senderName,IF(m.RecalledAt IS NULL,m.Body,NULL) text,m.RecalledAt IS NOT NULL recalled,m.CreatedAt createdAt FROM direct_messages m JOIN users x ON x.UserID=m.SenderID WHERE m.ConvID=? ORDER BY m.MsgID DESC LIMIT 150',
      [id],
    )
  ).reverse();
  await markChatSeen(u, 'direct', id, Number(items.at(-1)?.id || 0));
  return { id: c.id, items };
}
export async function sendDirect(u: User, id: number, raw: unknown) {
  const { text } = z.object({ text: clean(2000).refine((s) => s.length > 0) }).parse(raw);
  validateOutbound(text);
  const out = await tx(async (cx) => {
    const c = await conv(u, id, cx);
    // Chống spam: học sinh không gửi quá 5 tin liên tiếp khi gia sư chưa phản hồi.
    if (u.role === 'student') {
      const last = await rows(
        'SELECT SenderID s FROM direct_messages WHERE ConvID=? ORDER BY MsgID DESC LIMIT 5',
        [id],
        cx,
      );
      if (last.length === 5 && last.every((m) => m.s === u.id))
        throw new HttpError(409, 'Bạn đã gửi 5 tin liên tiếp. Hãy đợi gia sư phản hồi.');
    }
    const r = await write(
      'INSERT INTO direct_messages (ConvID,SenderID,Body) VALUES (?,?,?)',
      [id, u.id, text],
      cx,
    );
    await write(
      'UPDATE conversations SET LastMessageAt=CURRENT_TIMESTAMP WHERE ConvID=?',
      [id],
      cx,
    );
    const to = u.role === 'student' ? c.tutorId : c.studentId;
    const dup = await one(
      "SELECT 1 FROM notifications WHERE UserID=? AND Kind='dm' AND Ref=? AND IsRead=0",
      [to, id],
      cx,
    );
    if (!dup) await notify(cx, to, null, 'Tin nhắn mới từ ' + u.name.slice(0, 60) + '.', 'dm', id);
    return one(
      'SELECT m.MsgID id,m.SenderID senderId,x.FullName senderName,IF(m.RecalledAt IS NULL,m.Body,NULL) text,m.RecalledAt IS NOT NULL recalled,m.CreatedAt createdAt FROM direct_messages m JOIN users x ON x.UserID=m.SenderID WHERE m.MsgID=?',
      [r.insertId],
      cx,
    );
  });
  publishChatChange('direct', id);
  return out;
}
