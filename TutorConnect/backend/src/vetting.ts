import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { one, rows, tx, write } from './db.js';
import { HttpError, type User } from './domain.js';
import { clean, idSchema } from './catalog.js';
import { notify } from './bookings.js';
import { deletePrivate, putPrivate, readPrivate } from './private-objects.js';
import { evidenceDays, queuePrivateDelete } from './privacy.js';
import { audit } from './audit.js';
export const docKinds = {
  id_card: 'Giấy tờ tùy thân (CCCD/CMND)',
  degree: 'Bằng cấp / bảng điểm',
  certificate: 'Chứng chỉ (IELTS, nghiệp vụ…)',
  student_card: 'Thẻ sinh viên',
  teaching_photo: 'Ảnh buổi dạy / lớp học',
  other: 'Minh chứng khác',
} as const;
const qualification = ['degree', 'certificate', 'student_card'];
const docInput = z.object({
  kind: z.enum(Object.keys(docKinds) as [keyof typeof docKinds, ...(keyof typeof docKinds)[]]),
  title: clean(150).refine((s) => s.length >= 3, 'Cần tiêu đề.'),
  issuer: clean(150).optional(),
  year: z.number().int().min(1960).max(2100).nullish(),
  dataUrl: z.string().max(1_500_000),
});
async function readImage(dataUrl: string) {
  const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) throw new HttpError(400, 'Chỉ nhận ảnh JPEG, PNG hoặc WebP.');
  let data = Buffer.from(m[2], 'base64');
  const mime = m[1];
  if (data.length > 1024 * 1024) throw new HttpError(400, 'Mỗi ảnh tối đa 1 MiB.');
  const ok =
    mime === 'image/jpeg'
      ? data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
      : mime === 'image/png'
        ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  if (!ok) throw new HttpError(400, 'Nội dung ảnh không hợp lệ.');
  const probe = sharp(data, { limitInputPixels: 8_000_000, failOn: 'error' });
  try {
    const x = await probe.metadata();
    if (!x.width || !x.height || (x.pages ?? 1) > 1) throw new Error('unsupported-image');
    const safe = probe
      .rotate()
      .resize({ width: 1500, height: 1500, fit: 'inside', withoutEnlargement: true });
    data = await (
      mime === 'image/jpeg'
        ? safe.jpeg({ quality: 83 })
        : mime === 'image/webp'
          ? safe.webp({ quality: 83 })
          : safe.png()
    ).toBuffer();
    if (data.length > 1024 * 1024) throw new Error('size');
    return {
      data,
      mime,
      sha: createHash('sha256').update(data).digest('hex'),
      small: x.width < 320 || x.height < 240,
    };
  } catch {
    throw new HttpError(
      400,
      'Không đọc được ảnh tĩnh hoặc ảnh quá lớn sau khi làm sạch. Chọn lại một ảnh nhỏ hơn.',
    );
  }
}
async function tutorOf(u: User, cx?: any) {
  const t = await one(
    'SELECT TutorID id,Status status FROM tutors WHERE UserID=?' + (cx ? ' FOR UPDATE' : ''),
    [u.id],
    cx,
  );
  if (!t) throw new HttpError(404, 'Không có hồ sơ gia sư.');
  return t;
}
const meta =
  'SELECT DocID id,Kind kind,Title title,Issuer issuer,IssuedYear year,Mime mime,GREATEST(ByteCount,LENGTH(Payload)) bytes,PurgeAt purgeAt,PurgedAt purgedAt,Status status,AdminNote adminNote,CreatedAt createdAt,ReviewedAt reviewedAt FROM tutor_documents';
export async function listDocuments(u: User) {
  const t = await tutorOf(u);
  return rows(meta + ' WHERE TutorID=? ORDER BY DocID DESC', [t.id]);
}
export async function addDocument(u: User, raw: unknown) {
  const p = docInput.parse(raw),
    img = await readImage(p.dataUrl);
  const key = await putPrivate('evidence', img.data);
  try {
    return await tx(async (cx) => {
      const t = await tutorOf(u, cx);
      const n = Number(
        (
          await one(
            'SELECT COUNT(*) n FROM tutor_documents WHERE TutorID=? AND PurgedAt IS NULL AND PurgeAt>NOW()',
            [t.id],
            cx,
          )
        )?.n || 0,
      );
      if (n >= 8) throw new HttpError(409, 'Tối đa 8 minh chứng đang lưu. Hãy xóa bớt ảnh cũ.');
      // Keep at most one preserved verdict for each kind with no original image or identifiers.
      await write(
        'DELETE FROM tutor_documents WHERE TutorID=? AND Kind=? AND PurgedAt IS NOT NULL',
        [t.id, p.kind],
        cx,
      );
      const r = await write(
        "INSERT INTO tutor_documents (TutorID,Kind,Title,Issuer,IssuedYear,Mime,Payload,Sha256,ObjectKey,ByteCount,PurgeAt) VALUES (?,?,?,?,?,?,X'',?,?,?,DATE_ADD(NOW(),INTERVAL ? DAY))",
        [
          t.id,
          p.kind,
          p.title,
          p.issuer || '',
          p.year ?? null,
          img.mime,
          img.sha,
          key,
          img.data.length,
          evidenceDays,
        ],
        cx,
      );
      if (img.small)
        await write(
          "UPDATE tutor_documents SET AdminNote='Tiền kiểm tra: ảnh có kích thước nhỏ, nên yêu cầu ảnh rõ hơn.' WHERE DocID=?",
          [r.insertId],
          cx,
        );
      if (t.status === 'rejected')
        await write("UPDATE tutors SET Status='pending' WHERE TutorID=?", [t.id], cx);
      return one(meta + ' WHERE DocID=?', [r.insertId], cx);
    });
  } catch (e) {
    await deletePrivate('evidence', key);
    throw e;
  }
}
export async function removeDocument(u: User, id: number) {
  await tx(async (cx) => {
    const t = await tutorOf(u, cx);
    const d = await one(
      'SELECT Status status,ObjectKey objectKey FROM tutor_documents WHERE DocID=? AND TutorID=? FOR UPDATE',
      [id, t.id],
      cx,
    );
    if (!d) throw new HttpError(404, 'Không tìm thấy minh chứng.');
    if (d.status === 'verified')
      throw new HttpError(
        409,
        'Minh chứng đã xác minh. Bạn có thể gửi yêu cầu xóa ở mục Quyền riêng tư.',
      );
    await queuePrivateDelete(cx, 'evidence', d.objectKey);
    await write('DELETE FROM tutor_documents WHERE DocID=?', [id], cx);
  });
  return { ok: true };
}
// Never expose bytes by object key: resolve document membership and expiry on every read.
export async function readDocument(u: User, id: number) {
  const d = await one(
    'SELECT d.Mime mime,d.ObjectKey objectKey,t.UserID owner FROM tutor_documents d JOIN tutors t ON t.TutorID=d.TutorID WHERE d.DocID=? AND d.PurgedAt IS NULL AND d.PurgeAt>NOW()',
    [id],
  );
  if (!d || !d.objectKey || (u.role !== 'admin' && d.owner !== u.id))
    throw new HttpError(404, 'Không tìm thấy minh chứng đang lưu.');
  const payload = await readPrivate('evidence', d.objectKey).catch(() => {
    throw new HttpError(404, 'Ảnh minh chứng không khả dụng.');
  });
  if (u.role === 'admin') await audit(undefined, u.id, 'document.read', 'document', id);
  return { mime: d.mime, payload };
}
export type Check = {
  key: string;
  label: string;
  required: boolean;
  ok: boolean;
  verified?: boolean;
  hint?: string;
};
// Danh sách kiểm tra dùng chung cho gia sư (tự rà soát) và quản trị viên (đánh giá).
export async function checklist(
  tutorId: number,
): Promise<{ items: Check[]; readyToSubmit: boolean; readyToApprove: boolean }> {
  const t = await one(
    'SELECT t.*,(SELECT COUNT(*) FROM tutor_subjects WHERE TutorID=t.TutorID) ns,(SELECT COUNT(*) FROM tutor_grades WHERE TutorID=t.TutorID) ng,(SELECT COUNT(*) FROM tutor_availability WHERE TutorID=t.TutorID) na,EXISTS(SELECT 1 FROM profile_images WHERE UserID=t.UserID) av FROM tutors t WHERE t.TutorID=?',
    [tutorId],
  );
  if (!t) throw new HttpError(404, 'Không tìm thấy gia sư.');
  const docs = await rows(
    "SELECT Kind kind,Status status FROM tutor_documents WHERE TutorID=? AND ((PurgedAt IS NULL AND PurgeAt>NOW()) OR Status='verified')",
    [tutorId],
  );
  const media = await one(
    "SELECT COUNT(*) n FROM tutor_media WHERE TutorID=? AND Status='approved'",
    [tutorId],
  );
  const has = (kinds: string[]) => docs.some((d) => kinds.includes(d.kind)),
    ver = (kinds: string[]) => docs.some((d) => kinds.includes(d.kind) && d.status === 'verified');
  const items: Check[] = [
    {
      key: 'headline',
      label: 'Tiêu đề giới thiệu',
      required: true,
      ok: !!(t.Headline || '').trim(),
    },
    {
      key: 'bio',
      label: 'Giới thiệu bản thân (từ 100 ký tự)',
      required: true,
      ok: (t.Bio || '').trim().length >= 100,
      hint: 'Nêu phương pháp, đối tượng phù hợp và kết quả đã đạt.',
    },
    {
      key: 'education',
      label: 'Trường / học vấn',
      required: true,
      ok: !!(t.Education || '').trim(),
    },
    { key: 'price', label: 'Học phí mỗi buổi', required: true, ok: Number(t.HourlyRate) > 0 },
    { key: 'subjects', label: 'Môn dạy', required: true, ok: Number(t.ns) > 0 },
    { key: 'grades', label: 'Cấp lớp dạy', required: true, ok: Number(t.ng) > 0 },
    { key: 'availability', label: 'Lịch rảnh trong tuần', required: true, ok: Number(t.na) > 0 },
    {
      key: 'id_card',
      label: 'Ảnh giấy tờ tùy thân',
      required: true,
      ok: has(['id_card']),
      verified: ver(['id_card']),
      hint: 'Chỉ dùng ảnh minh họa trong bản demo. Không tải số định danh thật hoặc ảnh trẻ em.',
    },
    {
      key: 'qualification',
      label: 'Bằng cấp, chứng chỉ hoặc thẻ sinh viên',
      required: true,
      ok: has(qualification),
      verified: ver(qualification),
    },
    { key: 'avatar', label: 'Ảnh đại diện', required: false, ok: !!t.av },
    {
      key: 'experience_detail',
      label: 'Kinh nghiệm giảng dạy chi tiết / thành tích',
      required: false,
      ok: !!((t.Achievements || '') + (t.TeachingMethod || '')).trim(),
    },
    {
      key: 'teaching_photo',
      label: 'Ảnh buổi dạy / lớp học',
      required: false,
      ok: has(['teaching_photo']),
    },
    {
      key: 'intro_media',
      label: 'Video giới thiệu hoặc khóa học thử đã duyệt',
      required: false,
      ok: Number(media?.n || 0) > 0,
    },
  ];
  const req = items.filter((i) => i.required);
  return {
    items,
    readyToSubmit: req.every((i) => i.ok),
    readyToApprove: req.every((i) => i.ok && (i.verified === undefined || i.verified)),
  };
}
export async function myVerification(u: User) {
  const t = await tutorOf(u);
  const x = await one(
    'SELECT Status status,ReviewNote note,SubmittedAt submittedAt,ReviewedAt reviewedAt FROM tutors WHERE TutorID=?',
    [t.id],
  );
  return { ...x, ...(await checklist(t.id)) };
}
export async function submitForReview(u: User) {
  const t = await tutorOf(u),
    c = await checklist(t.id);
  if (!c.readyToSubmit)
    throw new HttpError(
      409,
      'Hồ sơ còn thiếu: ' +
        c.items
          .filter((i) => i.required && !i.ok)
          .map((i) => i.label)
          .join('; ') +
        '.',
    );
  await write(
    "UPDATE tutors SET SubmittedAt=CURRENT_TIMESTAMP,Status=IF(Status='rejected','pending',Status) WHERE TutorID=?",
    [t.id],
  );
  return myVerification(u);
}
const fmt = (s: string) => (s ? String(s).slice(0, 10) : null);
export async function adminTutorList() {
  return rows(`SELECT t.TutorID id,u.FullName name,u.Email email,t.Headline headline,t.Education education,t.City city,t.HourlyRate price,t.Status status,t.SubmittedAt submittedAt,
  (SELECT COUNT(*) FROM tutor_documents d WHERE d.TutorID=t.TutorID) docs,(SELECT COUNT(*) FROM tutor_documents d WHERE d.TutorID=t.TutorID AND d.Status='pending') docsPending,
  (SELECT COUNT(*) FROM tutor_media m WHERE m.TutorID=t.TutorID AND m.Status='pending') mediaPending,t.AvgRating rating,t.ReviewCount reviews,
  EXISTS(SELECT 1 FROM profile_images im WHERE im.UserID=t.UserID) hasAvatar
  FROM tutors t JOIN users u ON u.UserID=t.UserID ORDER BY (t.Status='pending') DESC,t.TutorID DESC LIMIT 300`);
}
export async function adminTutorDetail(id: number) {
  const t = await one(
    `SELECT t.*,u.FullName name,u.Email email,u.Phone phone,u.CreatedAt accountCreatedAt,EXISTS(SELECT 1 FROM profile_images im WHERE im.UserID=t.UserID) hasAvatar FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=?`,
    [id],
  );
  if (!t) throw new HttpError(404, 'Không tìm thấy gia sư.');
  const [subjects, grades, avail, docs, media, dupes, stats] = await Promise.all([
    rows(
      'SELECT s.SubjectName name FROM tutor_subjects x JOIN subjects s ON s.SubjectID=x.SubjectID WHERE x.TutorID=?',
      [id],
    ),
    rows(
      'SELECT g.GradeName name FROM tutor_grades x JOIN grade_levels g ON g.GradeID=x.GradeID WHERE x.TutorID=? ORDER BY g.SortOrder',
      [id],
    ),
    rows('SELECT DayOfWeek day,Slot slot FROM tutor_availability WHERE TutorID=?', [id]),
    rows(meta + ' WHERE TutorID=? ORDER BY DocID', [id]),
    rows(
      `SELECT MediaID id,Kind kind,Title title,Description description,Url url,Status status,AdminNote adminNote,SubjectID subjectId,(SELECT COUNT(*) FROM media_lessons l WHERE l.MediaID=tutor_media.MediaID) lessons FROM tutor_media WHERE TutorID=? ORDER BY MediaID DESC`,
      [id],
    ),
    rows(
      'SELECT DISTINCT a.DocID id,b.TutorID otherTutor FROM tutor_documents a JOIN tutor_documents b ON b.Sha256=a.Sha256 AND b.TutorID<>a.TutorID WHERE a.TutorID=? AND a.PurgedAt IS NULL AND b.PurgedAt IS NULL AND a.PurgeAt>NOW() AND b.PurgeAt>NOW()',
      [id],
    ),
    one(
      "SELECT COUNT(*) total,SUM(Status='completed') completed FROM tutor_requests WHERE TutorID=?",
      [id],
    ),
  ]);
  const flags: string[] = [];
  const age = t.BirthYear ? new Date().getFullYear() - Number(t.BirthYear) : null;
  if (age !== null && Number(t.ExperienceYears) > Math.max(0, age - 16))
    flags.push(
      'Số năm kinh nghiệm (' +
        t.ExperienceYears +
        ') không hợp lý so với năm sinh ' +
        t.BirthYear +
        '.',
    );
  if (Number(t.HourlyRate) > 0 && (Number(t.HourlyRate) < 40000 || Number(t.HourlyRate) > 800000))
    flags.push(
      'Học phí ' +
        Number(t.HourlyRate).toLocaleString('vi-VN') +
        ' đ/buổi nằm ngoài khoảng thường gặp (40.000–800.000 đ). Cần xác nhận lại.',
    );
  for (const d of dupes)
    flags.push(
      'Ảnh minh chứng #' +
        d.id +
        ' trùng nội dung với ảnh của gia sư #' +
        d.otherTutor +
        '. Cần kiểm tra giả mạo.',
    );
  if (age !== null && age < 18)
    flags.push('Gia sư dưới 18 tuổi theo năm sinh khai báo. Cần xác minh người giám hộ.');
  const c = await checklist(id);
  return {
    id,
    name: t.name,
    email: t.email,
    phone: t.phone || '',
    status: t.Status,
    reviewNote: t.ReviewNote,
    submittedAt: t.SubmittedAt,
    reviewedAt: t.ReviewedAt,
    accountCreatedAt: fmt(t.accountCreatedAt),
    profile: {
      headline: t.Headline,
      bio: t.Bio,
      education: t.Education,
      occupation: t.Occupation,
      experienceYears: t.ExperienceYears,
      price: Number(t.HourlyRate),
      city: t.City,
      district: t.District,
      mode: t.TeachingMode,
      gender: t.Gender,
      birthYear: t.BirthYear,
      achievements: t.Achievements,
      teachingMethod: t.TeachingMethod,
      goals: (t.Goals || '').split('|').filter(Boolean),
      avatar: t.hasAvatar ? '/api/avatars/' + t.UserID + '?admin=1' : null,
      subjects: subjects.map((x) => x.name),
      grades: grades.map((x) => x.name),
      availability: avail,
    },
    documents: docs,
    media,
    checklist: c,
    flags,
    activity: { requests: Number(stats?.total || 0), completed: Number(stats?.completed || 0) },
  };
}
const decision = z.object({
  status: z.enum(['approved', 'pending', 'rejected']),
  note: clean(500).optional(),
  override: z.boolean().optional(),
});
export async function adminDecideTutor(admin: User, id: number, raw: unknown) {
  const p = decision.parse(raw);
  await tx(async (cx) => {
    const t = await one(
      'SELECT TutorID id,UserID userId,Status status FROM tutors WHERE TutorID=? FOR UPDATE',
      [id],
      cx,
    );
    if (!t) throw new HttpError(404, 'Không tìm thấy gia sư.');
    if (p.status === 'rejected' && !(p.note && p.note.length >= 10))
      throw new HttpError(
        400,
        'Cần ghi lý do từ chối (ít nhất 10 ký tự) để gia sư biết cần bổ sung gì.',
      );
    if (p.status === 'approved' && t.status !== 'approved') {
      const c = await checklist(id);
      if (!c.readyToApprove) {
        const missing = c.items
          .filter((i) => i.required && (!i.ok || i.verified === false))
          .map((i) => i.label + (i.ok ? ' (chưa xác minh)' : ' (thiếu)'));
        if (!p.override)
          throw new HttpError(
            409,
            'Chưa đủ căn cứ để duyệt: ' + missing.join('; ') + '. Có thể duyệt ngoại lệ kèm lý do.',
          );
        if (!(p.note && p.note.length >= 10))
          throw new HttpError(400, 'Duyệt ngoại lệ cần ghi lý do (ít nhất 10 ký tự).');
      }
    }
    await write(
      'UPDATE tutors SET Status=?,ReviewNote=?,ReviewedAt=CURRENT_TIMESTAMP WHERE TutorID=?',
      [p.status, p.note || null, id],
      cx,
    );
    await notify(
      cx,
      t.userId,
      null,
      p.status === 'approved'
        ? 'Hồ sơ gia sư của bạn đã được duyệt và hiển thị công khai.'
        : p.status === 'rejected'
          ? 'Hồ sơ gia sư cần bổ sung: ' + p.note!.slice(0, 160)
          : 'Hồ sơ của bạn được chuyển về trạng thái chờ duyệt.',
      'profile',
    );
    await audit(
      cx,
      admin.id,
      'tutor.' + p.status + (p.override ? '.override' : ''),
      'tutor',
      id,
      p.note || '',
    );
  });
  return { ok: true };
}
const docDecision = z.object({
  status: z.enum(['verified', 'rejected', 'pending']),
  note: clean(300).optional(),
});
export async function adminDecideDocument(admin: User, id: number, raw: unknown) {
  const p = docDecision.parse(raw);
  if (p.status === 'rejected' && !(p.note && p.note.length >= 5))
    throw new HttpError(400, 'Cần ghi lý do từ chối minh chứng (ví dụ: ảnh mờ, tên không khớp).');
  await tx(async (cx) => {
    const d = await one(
      'SELECT d.DocID,t.UserID userId FROM tutor_documents d JOIN tutors t ON t.TutorID=d.TutorID WHERE d.DocID=? AND d.PurgedAt IS NULL AND d.PurgeAt>NOW() FOR UPDATE',
      [id],
      cx,
    );
    if (!d) throw new HttpError(404, 'Không tìm thấy minh chứng.');
    await write(
      "UPDATE tutor_documents SET PurgeAt=IF(?='pending',PurgeAt,DATE_ADD(NOW(),INTERVAL ? DAY)),Status=?,AdminNote=?,ReviewedAt=CURRENT_TIMESTAMP WHERE DocID=?",
      [p.status, evidenceDays, p.status, p.note || null, id],
      cx,
    );
    if (p.status === 'rejected')
      await notify(
        cx,
        d.userId,
        null,
        'Một minh chứng bị từ chối: ' + p.note!.slice(0, 150),
        'profile',
      );
    await audit(cx, admin.id, 'document.' + p.status, 'document', id, p.note || '');
  });
  return { ok: true };
}
export const docId = (v: unknown) => idSchema.parse(v);
