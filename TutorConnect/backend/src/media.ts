import { isIP } from 'node:net';
import { z } from 'zod';
import { one, rows, tx, write } from './db.js';
import { HttpError, type User } from './domain.js';
import { clean, idSchema } from './catalog.js';
import { notify } from './bookings.js';
import { audit } from './audit.js';
import { putPrivate, readPrivate, deletePrivate } from './private-objects.js';
import { adminScope, queuePrivateDelete } from './privacy.js';
import { verifyLearningFile } from './learning-upload.js';
// Video và khóa học thử miễn phí do gia sư đăng bằng liên kết YouTube/Vimeo/Google Drive; chỉ hiện công khai sau khi quản trị viên duyệt.
export function embedOf(raw: string): {
  embed: string;
  watch: string;
  provider: 'youtube' | 'vimeo' | 'drive';
} {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new HttpError(400, 'Liên kết không hợp lệ.');
  }
  if (u.protocol !== 'https:') throw new HttpError(400, 'Liên kết phải bắt đầu bằng https://.');
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let id: string | undefined;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com') {
    id =
      u.pathname === '/watch'
        ? u.searchParams.get('v') || undefined
        : u.pathname.match(/^\/(?:embed|shorts)\/([\w-]{11})/)?.[1];
  }
  if (id && /^[\w-]{11}$/.test(id))
    return {
      embed: 'https://www.youtube-nocookie.com/embed/' + id,
      watch: 'https://www.youtube.com/watch?v=' + id,
      provider: 'youtube',
    };
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const v = u.pathname.match(/(\d{6,12})/)?.[1];
    if (v)
      return {
        embed: 'https://player.vimeo.com/video/' + v,
        watch: 'https://vimeo.com/' + v,
        provider: 'vimeo',
      };
  }
  if (host === 'drive.google.com') {
    const d = u.pathname.match(/^\/file\/d\/([\w-]{10,80})/)?.[1];
    if (d)
      return {
        embed: 'https://drive.google.com/file/d/' + d + '/preview',
        watch: 'https://drive.google.com/file/d/' + d + '/view',
        provider: 'drive',
      };
  }
  throw new HttpError(
    400,
    'Chỉ hỗ trợ liên kết video YouTube, Vimeo hoặc tệp video Google Drive (đặt quyền "Bất kỳ ai có đường liên kết").',
  );
}
export function assessmentLink(raw: string) {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new HttpError(400, 'Liên kết bài kiểm tra không hợp lệ.');
  }
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    isIP(u.hostname) ||
    u.hostname.startsWith('[') ||
    !/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(u.hostname) ||
    /\.(?:localhost|local|internal|lan|test|invalid)$/.test(u.hostname)
  )
    throw new HttpError(
      400,
      'Dùng liên kết HTTPS có tên miền công khai, không chứa thông tin đăng nhập.',
    );
  return u;
}
export async function ensureScopedMedia() {
  const cols = await rows<{ name: string; type: string }>(
    "SELECT COLUMN_NAME name,COLUMN_TYPE type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tutor_media' AND COLUMN_NAME IN ('Kind','Visibility','OpenCount','UploadKey','UploadMime','UploadBytes')",
  );
  const stmts: string[] = [];
  if (!cols.find((c) => c.name === 'Kind')?.type.includes("'image'"))
    stmts.push("MODIFY Kind ENUM('video','course','assessment','image') NOT NULL");
  if (!cols.some((c) => c.name === 'Visibility'))
    stmts.push("ADD Visibility ENUM('public','enrolled') NOT NULL DEFAULT 'public'");
  if (!cols.some((c) => c.name === 'OpenCount'))
    stmts.push('ADD OpenCount INT UNSIGNED NOT NULL DEFAULT 0');
  for (const [name, type] of Object.entries({
    UploadKey: 'CHAR(36) NULL',
    UploadMime: 'VARCHAR(32) NULL',
    UploadBytes: 'INT UNSIGNED NOT NULL DEFAULT 0',
  }))
    if (!cols.some((c) => c.name === name)) stmts.push('ADD ' + name + ' ' + type);
  if (stmts.length) await write('ALTER TABLE tutor_media ' + stmts.join(', '));
}
const lesson = z.object({
  title: clean(150).refine((s) => s.length >= 2),
  url: z.string().max(500),
});
const input = z.object({
  kind: z.enum(['video', 'course', 'assessment', 'image']),
  visibility: z.enum(['public', 'enrolled']).default('public'),
  title: clean(150).refine((s) => s.length >= 5, 'Tiêu đề tối thiểu 5 ký tự.'),
  description: clean(1000).optional(),
  subjectId: idSchema.nullish(),
  url: z.string().max(500).optional(),
  lessons: z.array(lesson).max(20).optional(),
  keepUpload: z.boolean().optional(),
});
const listSql = `SELECT m.MediaID id,m.TutorID tutorId,m.Kind kind,m.Visibility visibility,m.OpenCount openCount,m.Title title,m.Description description,m.SubjectID subjectId,s.SubjectName subjectName,m.Url url,m.UploadMime uploadMime,m.UploadBytes uploadBytes,m.Status status,m.AdminNote adminNote,m.CreatedAt createdAt FROM tutor_media m LEFT JOIN subjects s ON s.SubjectID=m.SubjectID`;
async function withLessons(
  items: any[],
  viewerCanSeeAssessmentUrl = false,
  cx?: Parameters<typeof rows>[2],
) {
  if (!items.length) return [];
  const ls = await rows(
    'SELECT MediaID id,LessonID lessonId,Title title,Url url FROM media_lessons WHERE MediaID IN (' +
      items.map(() => '?').join(',') +
      ') ORDER BY MediaID,SortOrder,LessonID',
    items.map((i) => i.id),
    cx,
  );
  return items.map((i) => ({
    ...i,
    url: i.kind === 'assessment' && !viewerCanSeeAssessmentUrl ? '' : i.url,
    host: i.kind === 'assessment' && i.url ? assessmentLink(i.url).hostname : null,
    embed: i.kind === 'video' && i.url ? embedOf(i.url).embed : null,
    lessons: ls
      .filter((l) => l.id === i.id)
      .map((l) => ({ id: l.lessonId, title: l.title, url: l.url, embed: embedOf(l.url).embed })),
  }));
}
const tutorOf = async (u: User, cx?: any) => {
  const t = await one(
    'SELECT TutorID id FROM tutors WHERE UserID=?' + (cx ? ' FOR UPDATE' : ''),
    [u.id],
    cx,
  );
  if (!t) throw new HttpError(404, 'Không có hồ sơ gia sư.');
  return t.id as number;
};
function validate(p: z.infer<typeof input>, uploaded: boolean) {
  if ((p.kind === 'assessment' || p.visibility === 'enrolled') && !p.subjectId)
    throw new HttpError(
      400,
      'Cần chọn môn đang dạy cho bài kiểm tra hoặc nội dung chỉ dành cho lớp.',
    );
  if (uploaded) {
    if (!['video', 'image'].includes(p.kind) || p.url || p.lessons?.length)
      throw new HttpError(400, 'Chỉ dùng một nguồn học liệu cho ảnh/video.');
    return;
  }
  if (p.kind === 'image') throw new HttpError(400, 'Cần tải ảnh học liệu.');
  if (p.kind === 'assessment') {
    if (!p.url) throw new HttpError(400, 'Cần liên kết bài kiểm tra.');
    assessmentLink(p.url);
    return;
  }
  if (p.kind === 'video') {
    if (!p.url) throw new HttpError(400, 'Cần liên kết video.');
    embedOf(p.url);
    return;
  }
  if (!p.lessons?.length)
    throw new HttpError(400, 'Khóa học cần ít nhất một bài học (tiêu đề + liên kết video).');
  for (const l of p.lessons) embedOf(l.url);
}
export async function myMedia(u: User) {
  return withLessons(
    await rows(listSql + ' WHERE m.TutorID=? ORDER BY m.MediaID DESC', [await tutorOf(u)]),
    true,
  );
}
export async function saveMedia(u: User, raw: unknown, id?: number, file?: Buffer) {
  const p = input.parse(raw);
  validate(p, !!file || !!p.keepUpload);
  if (file && p.keepUpload) throw new HttpError(400, 'Chọn một nguồn tệp.');
  const safe = file ? await verifyLearningFile(p.kind, file) : null;
  let added: string | null = null;
  try {
    return await tx(async (cx) => {
      const tid = await tutorOf(u, cx);
      const old = id
        ? await one(
            'SELECT Kind kind,UploadKey objectKey,UploadMime mime,UploadBytes bytes FROM tutor_media WHERE MediaID=? AND TutorID=? FOR UPDATE',
            [id, tid],
            cx,
          )
        : undefined;
      if (id && !old) throw new HttpError(404, 'Không tìm thấy nội dung.');
      if (
        !id &&
        Number(
          (await one('SELECT COUNT(*) n FROM tutor_media WHERE TutorID=?', [tid], cx))?.n || 0,
        ) >= 12
      )
        throw new HttpError(409, 'Mỗi gia sư đăng tối đa 12 nội dung.');
      if (
        p.subjectId &&
        !(await one(
          'SELECT 1 FROM tutor_subjects WHERE TutorID=? AND SubjectID=?',
          [tid, p.subjectId],
          cx,
        ))
      )
        throw new HttpError(400, 'Chỉ chọn môn đang dạy trong hồ sơ gia sư.');
      if (p.keepUpload && (!old?.objectKey || old.kind !== p.kind))
        throw new HttpError(400, 'Không tìm thấy tệp phù hợp để giữ lại.');
      if (safe) added = await putPrivate('learning', safe.data);
      const key = added || (p.keepUpload ? old?.objectKey : null) || null;
      const mime = safe?.mime || (p.keepUpload ? old?.mime : null) || null;
      const bytes = safe?.data.length || (p.keepUpload ? old?.bytes : 0) || 0;
      const url = key
        ? ''
        : p.kind === 'assessment'
          ? assessmentLink(p.url!).href
          : p.kind === 'video'
            ? embedOf(p.url!).watch
            : '';
      if (url.length > 500) throw new HttpError(400, 'Liên kết dài quá 500 ký tự.');
      if (id) {
        await write(
          "UPDATE tutor_media SET Kind=?,Visibility=?,Title=?,Description=?,SubjectID=?,Url=?,UploadKey=?,UploadMime=?,UploadBytes=?,Status='pending',AdminNote=NULL,ReviewedAt=NULL WHERE MediaID=?",
          [
            p.kind,
            p.visibility,
            p.title,
            p.description || '',
            p.subjectId ?? null,
            url,
            key,
            mime,
            bytes,
            id,
          ],
          cx,
        );
        await write('DELETE FROM media_lessons WHERE MediaID=?', [id], cx);
        if (old?.objectKey && old.objectKey !== key)
          await queuePrivateDelete(cx, 'learning', old.objectKey);
      } else
        id = (
          await write(
            'INSERT INTO tutor_media (TutorID,Kind,Visibility,Title,Description,SubjectID,Url,UploadKey,UploadMime,UploadBytes) VALUES (?,?,?,?,?,?,?,?,?,?)',
            [
              tid,
              p.kind,
              p.visibility,
              p.title,
              p.description || '',
              p.subjectId ?? null,
              url,
              key,
              mime,
              bytes,
            ],
            cx,
          )
        ).insertId;
      if (p.kind === 'course')
        for (const [i, l] of p.lessons!.entries())
          await write(
            'INSERT INTO media_lessons (MediaID,SortOrder,Title,Url) VALUES (?,?,?,?)',
            [id, i, l.title, l.url.trim()],
            cx,
          );
      return (await withLessons(await rows(listSql + ' WHERE m.MediaID=?', [id], cx), true, cx))[0];
    });
  } catch (e) {
    if (added) await deletePrivate('learning', added);
    throw e;
  }
}
export async function removeMedia(u: User, id: number) {
  return tx(async (cx) => {
    const tid = await tutorOf(u, cx);
    const old = await one(
      'SELECT UploadKey objectKey FROM tutor_media WHERE MediaID=? AND TutorID=? FOR UPDATE',
      [id, tid],
      cx,
    );
    if (!old) throw new HttpError(404, 'Không tìm thấy nội dung.');
    await queuePrivateDelete(cx, 'learning', old.objectKey);
    await write('DELETE FROM tutor_media WHERE MediaID=? AND TutorID=?', [id, tid], cx);
    return { ok: true };
  });
}
export async function publicMedia(tutorId: number) {
  return withLessons(
    await rows(
      listSql +
        " JOIN tutors t ON t.TutorID=m.TutorID JOIN users u ON u.UserID=t.UserID WHERE m.TutorID=? AND m.Visibility='public' AND m.Status='approved' AND t.Status='approved' AND u.IsActive=1 ORDER BY m.MediaID DESC",
      [tutorId],
    ),
  );
}
export async function library(query: Record<string, unknown>) {
  const q = z
    .object({
      subjectId: idSchema.optional(),
      kind: z.enum(['video', 'course', 'assessment', 'image']).optional(),
    })
    .parse({ subjectId: query.subjectId || undefined, kind: query.kind || undefined });
  const where = [
      "m.Visibility='public' AND m.Status='approved' AND t.Status='approved' AND u.IsActive=1",
    ],
    args: any[] = [];
  if (q.subjectId) {
    where.push('m.SubjectID=?');
    args.push(q.subjectId);
  }
  if (q.kind) {
    where.push('m.Kind=?');
    args.push(q.kind);
  }
  const items = await rows(
    listSql
      .replace(
        'FROM tutor_media m',
        'FROM tutor_media m JOIN tutors t ON t.TutorID=m.TutorID JOIN users u ON u.UserID=t.UserID',
      )
      .replace('m.Title title', 'u.FullName tutorName,t.AvgRating tutorRating,m.Title title') +
      ' WHERE ' +
      where.join(' AND ') +
      ' ORDER BY m.MediaID DESC LIMIT 36',
    args,
  );
  return { items: await withLessons(items) };
}
export async function adminMedia(status: unknown) {
  const st = z
    .enum(['pending', 'approved', 'rejected'])
    .optional()
    .parse(status || undefined);
  const items = await rows(
    listSql
      .replace(
        'FROM tutor_media m',
        'FROM tutor_media m JOIN tutors t ON t.TutorID=m.TutorID JOIN users u ON u.UserID=t.UserID',
      )
      .replace('m.Title title', 'u.FullName tutorName,m.Title title') +
      (st ? ' WHERE m.Status=?' : '') +
      " ORDER BY (m.Status='pending') DESC,m.MediaID DESC LIMIT 200",
    st ? [st] : [],
  );
  return withLessons(items, true);
}
const decision = z.object({
  status: z.enum(['approved', 'rejected', 'pending']),
  note: clean(500).optional(),
});
export async function adminDecideMedia(admin: User, id: number, raw: unknown) {
  const p = decision.parse(raw);
  if (p.status === 'rejected' && !(p.note && p.note.length >= 10))
    throw new HttpError(400, 'Cần ghi lý do từ chối (ít nhất 10 ký tự).');
  await tx(async (cx) => {
    const m = await one(
      'SELECT m.MediaID,m.Title,m.Visibility visibility,t.UserID userId FROM tutor_media m JOIN tutors t ON t.TutorID=m.TutorID WHERE m.MediaID=? FOR UPDATE',
      [id],
      cx,
    );
    if (!m) throw new HttpError(404, 'Không tìm thấy nội dung.');
    await write(
      'UPDATE tutor_media SET Status=?,AdminNote=?,ReviewedAt=CURRENT_TIMESTAMP WHERE MediaID=?',
      [p.status, p.note || null, id],
      cx,
    );
    await notify(
      cx,
      m.userId,
      null,
      p.status === 'approved'
        ? 'Nội dung "' +
            m.Title.slice(0, 60) +
            '" đã được duyệt. ' +
            (m.visibility === 'enrolled'
              ? 'Chỉ hiển thị cho lớp đã đăng ký đúng môn.'
              : 'Nội dung có thể hiển thị công khai.')
        : p.status === 'rejected'
          ? 'Nội dung "' + m.Title.slice(0, 50) + '" chưa được duyệt: ' + p.note!.slice(0, 130)
          : 'Nội dung được chuyển về chờ duyệt.',
      'media',
    );
    await audit(cx, admin.id, 'media.' + p.status, 'media', id, p.note || '');
  });
  return { ok: true };
}

const published = "m.Status='approved' AND t.Status='approved' AND u.IsActive=1";
const joinMedia = listSql.replace(
  'FROM tutor_media m',
  'FROM tutor_media m JOIN tutors t ON t.TutorID=m.TutorID JOIN users u ON u.UserID=t.UserID',
);
const classJoin = ` FROM tutor_requests b
 LEFT JOIN booking_children bc ON bc.request_id=b.RequestID
 LEFT JOIN family_children fc ON fc.id=bc.child_id AND fc.guardian_id=b.StudentUserID
 JOIN tutors t ON t.TutorID=b.TutorID JOIN users u ON u.UserID=t.UserID
 JOIN subjects s ON s.SubjectID=b.SubjectID
 WHERE b.StudentUserID=? AND bc.child_id <=> ? AND (bc.child_id IS NULL OR (fc.id IS NOT NULL AND fc.withdrawn_at IS NULL))
 AND b.Status IN ('accepted','completed') AND t.Status='approved' AND u.IsActive=1`;
const accessCheck = `EXISTS(SELECT 1 FROM tutor_requests b
 LEFT JOIN booking_children bc ON bc.request_id=b.RequestID
 LEFT JOIN family_children fc ON fc.id=bc.child_id AND fc.guardian_id=b.StudentUserID
 WHERE b.TutorID=m.TutorID AND b.SubjectID=m.SubjectID AND b.StudentUserID=? AND bc.child_id <=> ?
 AND (bc.child_id IS NULL OR (fc.id IS NOT NULL AND fc.withdrawn_at IS NULL)) AND b.Status IN ('accepted','completed'))`;
export async function classMedia(u: User, q: Record<string, unknown>) {
  const p = z
    .object({
      tutorId: idSchema.optional(),
      subjectId: idSchema.optional(),
      childId: idSchema.optional(),
      bookingId: idSchema.optional(),
    })
    .parse(q);
  if (p.bookingId) {
    const booking = await one(
      `SELECT b.TutorID tutorId,b.SubjectID subjectId,bc.child_id childId
   FROM tutor_requests b LEFT JOIN booking_children bc ON bc.request_id=b.RequestID
   LEFT JOIN family_children fc ON fc.id=bc.child_id AND fc.guardian_id=b.StudentUserID
   WHERE b.RequestID=? AND b.StudentUserID=? AND b.Status IN ('accepted','completed')
   AND (bc.child_id IS NULL OR (fc.id IS NOT NULL AND fc.withdrawn_at IS NULL))`,
      [p.bookingId, u.id],
    );
    if (!booking) throw new HttpError(404, 'Không tìm thấy lớp đã xác nhận cho yêu cầu này.');
    p.tutorId = Number(booking.tutorId);
    p.subjectId = Number(booking.subjectId);
    p.childId = booking.childId == null ? undefined : Number(booking.childId);
  }
  const classes = await rows(
    'SELECT DISTINCT b.TutorID tutorId,b.SubjectID subjectId,u.FullName tutorName,s.SubjectName subjectName' +
      classJoin +
      ' ORDER BY u.FullName,s.SubjectName',
    [u.id, p.childId ?? null],
  );
  const selected =
    p.tutorId && p.subjectId
      ? classes.find((c) => Number(c.tutorId) === p.tutorId && Number(c.subjectId) === p.subjectId)
      : classes[0];
  if ((p.tutorId || p.subjectId) && !selected)
    throw new HttpError(404, 'Không tìm thấy lớp đã xác nhận cho hồ sơ học này.');
  const items = selected
    ? await withLessons(
        await rows(
          joinMedia +
            ' WHERE ' +
            published +
            ' AND m.TutorID=? AND m.SubjectID=? AND ' +
            accessCheck +
            ' ORDER BY m.CreatedAt DESC,m.MediaID DESC',
          [selected.tutorId, selected.subjectId, u.id, p.childId ?? null],
        ),
      )
    : [];
  return { classes, selected: selected || null, profileChildId: p.childId ?? null, items };
}
export async function openAssessment(user: User | null, id: number, rawChild: unknown) {
  const childId = rawChild === undefined ? null : idSchema.parse(rawChild);
  const args: any[] = [id];
  let priv = '';
  if (user?.role === 'student') {
    priv = " OR (m.Visibility='enrolled' AND " + accessCheck + ')';
    args.push(user.id, childId);
  }
  return tx(async (cx) => {
    const m = await one(
      joinMedia +
        " WHERE m.MediaID=? AND m.Kind='assessment' AND " +
        published +
        " AND (m.Visibility='public'" +
        priv +
        ') FOR UPDATE',
      args,
      cx,
    );
    if (!m) throw new HttpError(404, 'Không tìm thấy bài kiểm tra hoặc bạn chưa có quyền mở.');
    const url = assessmentLink(m.url).href;
    await write(
      'UPDATE tutor_media SET OpenCount=LEAST(OpenCount+1,4294967295) WHERE MediaID=?',
      [id],
      cx,
    );
    return url;
  });
}
export async function tutorMediaSubjects(u: User) {
  return rows(
    'SELECT s.SubjectID id,s.SubjectName name FROM tutor_subjects ts JOIN subjects s ON s.SubjectID=ts.SubjectID WHERE ts.TutorID=? ORDER BY s.SubjectName',
    [await tutorOf(u)],
  );
}

// Recheck permission on every image or Range request. IDs and metadata are not access tokens.
export async function learningFile(viewer: User | null, id: number, rawChild: unknown) {
  const child = rawChild === undefined ? null : idSchema.parse(rawChild);
  const args: any[] = [id];
  let allowed = '(' + published + " AND m.Visibility='public')";
  if (viewer?.role === 'tutor') {
    allowed += ' OR t.UserID=?';
    args.push(viewer.id);
  }
  if (viewer?.role === 'student') {
    allowed += ' OR (' + published + " AND m.Visibility='enrolled' AND " + accessCheck + ')';
    args.push(viewer.id, child);
  }
  if (viewer?.role === 'admin' && ['vetting', 'super'].includes(await adminScope(viewer.id)))
    allowed += ' OR 1=1';
  const m = await one(
    'SELECT m.UploadKey objectKey,m.UploadMime mime FROM tutor_media m JOIN tutors t ON t.TutorID=m.TutorID JOIN users u ON u.UserID=t.UserID WHERE m.MediaID=? AND m.UploadKey IS NOT NULL AND (' +
      allowed +
      ')',
    args,
  );
  if (!m || !['image/webp', 'video/mp4', 'video/webm'].includes(m.mime))
    throw new HttpError(404, 'Không tìm thấy tệp học liệu hoặc bạn chưa có quyền xem.');
  try {
    return { mime: m.mime as string, data: await readPrivate('learning', m.objectKey) };
  } catch {
    throw new HttpError(404, 'Tệp học liệu không còn khả dụng.');
  }
}
