import express, { type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { gate, readUser } from './auth.js';
import { idSchema } from './catalog.js';
import { HttpError, type User } from './domain.js';
import { compareBudgets } from './budget.js';
import { getJournal, saveJournal, timeline, updateHomework } from './journal.js';
import { adminReports, dismissReport, reportReview } from './reviews.js';
import {
  addDocument,
  adminDecideDocument,
  adminTutorDetail,
  listDocuments,
  myVerification,
  readDocument,
  removeDocument,
  submitForReview,
} from './vetting.js';
import {
  adminDecideMedia,
  adminMedia,
  learningFile,
  classMedia,
  library,
  myMedia,
  openAssessment,
  publicMedia,
  removeMedia,
  saveMedia,
  tutorMediaSubjects,
} from './media.js';
import { unpackLearningUpload, uploadLimit } from './learning-upload.js';
import { listConversations, readConversation, sendDirect, startConversation } from './dm.js';
import { chat } from './chatbot.js';
import { analytics } from './analytics.js';
import { dashboardInsights } from './dashboard-insights.js';
import * as G from './google.js';
import { afterAccepted } from './google.js';
import { freeSlots } from './bookings.js';
export const v3 = express.Router();
const wrap =
  (h: (q: express.Request, r: express.Response) => unknown): RequestHandler =>
  async (q, r) => {
    r.json(await h(q, r));
  };
const me = (r: express.Response) => r.locals.user as User;
const pid = (q: express.Request, name = 'id') => idSchema.parse(q.params[name]);
const lim = (limit: number, msg: string) =>
  rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_q, r) => {
      r.status(429).json({ error: msg });
    },
  });
const chatLimit = lim(20, 'Bạn gửi quá nhanh. Vui lòng chờ một chút.'),
  googleLimit = lim(20, 'Quá nhiều thao tác Google. Vui lòng chờ một chút.'),
  dmLimit = lim(30, 'Bạn nhắn quá nhanh. Vui lòng chờ một chút.'),
  reportLimit = lim(10, 'Bạn báo cáo quá nhiều lần.');
const any = gate('student', 'tutor');
// Gợi ý & tìm kiếm
v3.post(
  '/recommend/compare-budget',
  chatLimit,
  wrap(async (q) => compareBudgets(q.body, await readUser(q))),
);
v3.post(
  '/chatbot',
  chatLimit,
  wrap(async (q) => chat(q.body, await readUser(q))),
);
// Lịch & nhật ký
v3.get(
  '/journal',
  any,
  wrap((q, r) => timeline(me(r), q.query)),
);
v3.get(
  '/bookings/:id/journal',
  any,
  wrap((q, r) => getJournal(me(r), pid(q))),
);
v3.put(
  '/bookings/:id/journal',
  gate('tutor'),
  wrap((q, r) => saveJournal(me(r), pid(q), q.body)),
);
v3.patch(
  '/bookings/:id/journal/homework',
  any,
  wrap((q, r) => updateHomework(me(r), pid(q), q.body)),
);
// Đánh giá
v3.post(
  '/reviews/:id/report',
  reportLimit,
  gate('student', 'tutor'),
  wrap(async (q, r) => {
    const x = await reportReview(me(r), pid(q), q.body);
    r.status(201);
    return x;
  }),
);
// Hồ sơ gia sư: minh chứng, xác minh, nội dung học thử
v3.get(
  '/tutor/verification',
  gate('tutor'),
  wrap((_q, r) => myVerification(me(r))),
);
v3.post(
  '/tutor/submit-review',
  gate('tutor'),
  wrap((_q, r) => submitForReview(me(r))),
);
v3.get(
  '/tutor/documents',
  gate('tutor'),
  wrap((_q, r) => listDocuments(me(r))),
);
v3.post(
  '/tutor/documents',
  gate('tutor'),
  wrap(async (q, r) => {
    const x = await addDocument(me(r), q.body);
    r.status(201);
    return x;
  }),
);
v3.delete(
  '/tutor/documents/:id',
  gate('tutor'),
  wrap((q, r) => removeDocument(me(r), pid(q))),
);
v3.get('/documents/:id/file', gate('tutor', 'admin'), async (q, r) => {
  const d = await readDocument(me(r), pid(q));
  r.set({
    'Content-Type': d.mime,
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  }).send(d.payload);
});
v3.get(
  '/tutor/media/subjects',
  gate('tutor'),
  wrap((_q, r) => tutorMediaSubjects(me(r))),
);
v3.get(
  '/student/class-media',
  gate('student'),
  wrap((q, r) => classMedia(me(r), q.query)),
);
const examLimit = lim(36, 'Bạn mở bài kiểm tra quá nhiều lần.');
v3.get('/assessments/:id/open', examLimit, async (q, r) => {
  if (q.method !== 'GET') return void r.sendStatus(405);
  const url = await openAssessment(await readUser(q), pid(q), q.query.childId);
  r.set('Referrer-Policy', 'no-referrer').redirect(302, url);
});
const mediaUpload = express.raw({
  type: 'application/octet-stream',
  limit: uploadLimit,
  inflate: false,
});
const uploadRate = lim(24, 'Bạn tải học liệu quá nhanh.');
v3.post(
  '/tutor/media-upload',
  gate('tutor'),
  uploadRate,
  mediaUpload,
  wrap(async (q, r) => {
    const { meta, file } = unpackLearningUpload(q.body);
    const x = await saveMedia(me(r), meta, undefined, file);
    r.status(201);
    return x;
  }),
);
v3.put(
  '/tutor/media-upload/:id',
  gate('tutor'),
  uploadRate,
  mediaUpload,
  wrap(async (q, r) => {
    const { meta, file } = unpackLearningUpload(q.body);
    return saveMedia(me(r), meta, pid(q), file);
  }),
);
v3.get('/media/:id/file', async (q, r) => {
  const { mime, data } = await learningFile(await readUser(q), pid(q), q.query.childId);
  r.set({
    'Content-Type': mime,
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
  });
  const range = q.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    const start = m?.[1] ? Number(m[1]) : m?.[2] ? Math.max(0, data.length - Number(m[2])) : -1;
    const end = m?.[1] && m[2] ? Math.min(Number(m[2]), data.length - 1) : data.length - 1;
    if (
      !m ||
      (!m[1] && !m[2]) ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      start >= data.length ||
      end < start
    ) {
      r.status(416)
        .set('Content-Range', 'bytes */' + data.length)
        .end();
      return;
    }
    r.status(206)
      .set('Content-Range', `bytes ${start}-${end}/${data.length}`)
      .set('Content-Length', String(end - start + 1))
      .end(q.method === 'HEAD' ? undefined : data.subarray(start, end + 1));
    return;
  }
  r.set('Content-Length', String(data.length)).end(q.method === 'HEAD' ? undefined : data);
});
v3.get(
  '/tutor/media',
  gate('tutor'),
  wrap((_q, r) => myMedia(me(r))),
);
v3.post(
  '/tutor/media',
  gate('tutor'),
  wrap(async (q, r) => {
    const x = await saveMedia(me(r), q.body);
    r.status(201);
    return x;
  }),
);
v3.put(
  '/tutor/media/:id',
  gate('tutor'),
  wrap((q, r) => saveMedia(me(r), q.body, pid(q))),
);
v3.delete(
  '/tutor/media/:id',
  gate('tutor'),
  wrap((q, r) => removeMedia(me(r), pid(q))),
);
v3.get(
  '/tutors/:id/media',
  wrap((q) => publicMedia(pid(q))),
);
v3.get(
  '/library',
  wrap((q) => library(q.query)),
);
// Tin nhắn trực tiếp
v3.get(
  '/conversations',
  any,
  wrap((_q, r) => listConversations(me(r))),
);
v3.post(
  '/conversations',
  gate('student'),
  wrap((q, r) => startConversation(me(r), q.body)),
);
v3.get(
  '/conversations/:id',
  any,
  wrap((q, r) => readConversation(me(r), pid(q))),
);
v3.post(
  '/conversations/:id/messages',
  dmLimit,
  any,
  wrap(async (q, r) => {
    const x = await sendDirect(me(r), pid(q), q.body);
    r.status(201);
    return x;
  }),
);
// Google
v3.get(
  '/google/status',
  any,
  wrap((_q, r) => G.status(me(r))),
);
v3.post(
  '/google/connect',
  googleLimit,
  any,
  wrap((q, r) => G.connectUrl(me(r), q.body?.features)),
);
v3.get('/google/callback', gate('student', 'tutor'), async (q, r) => {
  const back = '/' + me(r).role + '/integrations';
  try {
    await G.handleCallback(me(r), String(q.query.code || ''), String(q.query.state || ''));
    if (q.query.error) throw new HttpError(400, 'Bạn đã từ chối cấp quyền.');
    r.redirect(back + '?google=ok');
  } catch (e) {
    r.redirect(
      back +
        '?google=error&reason=' +
        encodeURIComponent(e instanceof HttpError ? e.message : 'Không kết nối được Google.'),
    );
  }
});
v3.delete(
  '/google/connection',
  any,
  wrap((_q, r) => G.disconnect(me(r))),
);
v3.post(
  '/google/calendar/sync',
  googleLimit,
  any,
  wrap((_q, r) => G.syncCalendar(me(r))),
);
v3.post(
  '/google/tasks/sync',
  googleLimit,
  any,
  wrap((_q, r) => G.syncTasks(me(r))),
);
v3.get(
  '/google/classroom/courses',
  googleLimit,
  any,
  wrap((_q, r) => G.classroomCourses(me(r))),
);
v3.post(
  '/google/classroom/courses',
  googleLimit,
  gate('tutor'),
  wrap((q, r) => G.createCourse(me(r), q.body)),
);
v3.post(
  '/google/classroom/invite',
  googleLimit,
  gate('tutor'),
  wrap((q, r) => G.inviteToCourse(me(r), q.body)),
);
v3.post(
  '/google/classroom/assign',
  googleLimit,
  gate('tutor'),
  wrap((q, r) => G.assignHomework(me(r), q.body)),
);
v3.post(
  '/bookings/:id/meet',
  googleLimit,
  gate('tutor'),
  wrap((q, r) => G.createMeet(me(r), pid(q))),
);
v3.get(
  '/bookings/:id/documents',
  any,
  wrap((q, r) => G.listDocuments(me(r), pid(q))),
);
v3.post(
  '/google/drive/upload',
  googleLimit,
  any,
  wrap((q, r) => G.uploadDocument(me(r), q.body)),
);
v3.post(
  '/google/gmail/remind',
  googleLimit,
  any,
  wrap((q, r) => G.sendReminder(me(r), q.body)),
);
// Quản trị (đặt trước route /admin/:section chung)
v3.get(
  '/admin/analytics',
  gate('admin'),
  wrap(() => analytics()),
);
v3.get(
  '/admin/dashboard-insights',
  gate('admin'),
  wrap(() => dashboardInsights()),
);
v3.get(
  '/admin/reports',
  gate('admin'),
  wrap((q) => adminReports(q.query.status)),
);
v3.patch(
  '/admin/reports/:id',
  gate('admin'),
  wrap((q, r) => dismissReport(me(r), pid(q), q.body)),
);
v3.get(
  '/admin/media',
  gate('admin'),
  wrap((q) => adminMedia(q.query.status)),
);
v3.patch(
  '/admin/media/:id',
  gate('admin'),
  wrap((q, r) => adminDecideMedia(me(r), pid(q), q.body)),
);
v3.get(
  '/admin/tutors/:id/review',
  gate('admin'),
  wrap((q) => adminTutorDetail(pid(q))),
);
v3.patch(
  '/admin/documents/:id',
  gate('admin'),
  wrap((q, r) => adminDecideDocument(me(r), pid(q), q.body)),
);
export { afterAccepted, freeSlots, z };
