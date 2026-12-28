import { z } from 'zod';
import { one, write } from './db.js';
import { HttpError } from './domain.js';
export const avatarUrl = (id: number) => '/api/avatars/' + id;
export async function getAvatarUrl(id: number) {
  return (await one('SELECT 1 FROM profile_images WHERE UserID=?', [id])) ? avatarUrl(id) : null;
}
export async function readAvatar(id: number) {
  const found = await one(
    "SELECT a.MimeType mime,a.Payload payload FROM profile_images a JOIN users u ON a.UserID=u.UserID LEFT JOIN tutors t ON t.UserID=u.UserID WHERE a.UserID=? AND u.IsActive=1 AND t.Status='approved'",
    [id],
  );
  if (!found) throw new HttpError(404, 'Không có ảnh đại diện.');
  return found;
}
export async function readOwnAvatar(id: number) {
  const found = await one(
    'SELECT MimeType mime,Payload payload FROM profile_images WHERE UserID=?',
    [id],
  );
  if (!found) throw new HttpError(404, 'Không có ảnh đại diện.');
  return found;
}
export async function saveAvatar(id: number, raw: unknown) {
  const s = z.object({ dataUrl: z.string().max(700000) }).parse(raw).dataUrl;
  const m = s.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) throw new HttpError(400, 'Chỉ nhận ảnh JPEG, PNG hoặc WebP.');
  const data = Buffer.from(m[2], 'base64'),
    mime = m[1];
  if (data.length > 512 * 1024) throw new HttpError(400, 'Ảnh tối đa 512 KiB.');
  const ok =
    mime === 'image/jpeg'
      ? data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
      : mime === 'image/png'
        ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  if (!ok) throw new HttpError(400, 'Nội dung ảnh không hợp lệ.');
  await write(
    'INSERT INTO profile_images (UserID,MimeType,Payload) VALUES (?,?,?) ON DUPLICATE KEY UPDATE MimeType=?,Payload=?',
    [id, mime, data, mime, data],
  );
  return { avatar: '/api/profile/avatar?v=' + Date.now() };
}
export async function removeAvatar(id: number) {
  await write('DELETE FROM profile_images WHERE UserID=?', [id]);
  return { avatar: null };
}
