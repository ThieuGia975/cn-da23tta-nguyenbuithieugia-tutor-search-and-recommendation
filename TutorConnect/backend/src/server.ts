import {
  ensureAccountSecurity,
  securityRouter,
  securityFor,
  startMfa,
  clearMfa,
  record,
} from './account-security.js';
import { socialAuthRouter, ensureSocialAuth } from './social-auth.js';
import { seriesTrackingRouter } from './series-tracking.js';
import { ensureBookingHolds, holdMinutes, startBookingHoldWorker } from './booking-holds.js';
import { ensurePayments, paymentsRouter } from './payments.js';
import { ensurePersonalCalendar, listNotes, saveNote, removeNote } from './personal-calendar.js';
import { ensureReschedules, propose, rescheduleHistory, resolveProposal } from './rescheduling.js';
import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { waitForDatabase } from './db-ready.js';
import { existsSync, readFileSync } from 'node:fs';
import { db, one, write, tx } from './db.js';
import {
  cookie,
  cookieOptions,
  gate,
  publicAuth,
  isAdminRequest,
  sessionCookie,
  sessionOptions,
  passwordHash,
  readUser,
  tokenFor,
  upgradePassword,
  verifyPassword,
} from './auth.js';
import {
  assistant,
  changeFavorite,
  clean,
  compareTutors,
  favorites,
  getMeta,
  getProfile,
  homeStats,
  idSchema,
  search,
  tutorDetail,
  updateProfile,
} from './catalog.js';
import {
  addReview,
  createBookingInTx,
  freeSlots,
  getBookings,
  getMessages,
  notices,
  postMessage,
  updateBooking,
} from './bookings.js';
import { adminList, adminUpdate, catalogChange, dashboard } from './admin.js';
import { HttpError, type User } from './domain.js';
import { ensureSubjectPricing } from './subject-pricing.js';
import { ensureScopedMedia } from './media.js';
import { ensureV3 } from './v3-schema.js';
import { seedDemoV3 } from './seed-v3.js';
import { v3, afterAccepted } from './routes-v3.js';
import {
  ensurePrivacy,
  privacyRouter,
  protectAdminScopes,
  lockChild,
  migrateLegacyImages,
  startPrivacyMaintenance,
} from './privacy.js';
import { ensureLessonsPlus, lessonsPlusRouter } from './lessons-plus.js';
import { ensureLedger, ledgerRouter } from './ledger.js';
import { ensureReminders, startReminderWorker } from './reminders.js';
import { ensurePersonalization, personalizationRouter } from './personalization.js';
import {
  ensureFitFeedback,
  fitRouter,
  recommendWithFit,
  attributeFitBooking,
} from './fit-feedback.js';
import { ensureTrust, trustRouter, attachChatRealtime } from './trust.js';
import {
  accountModerationRouter,
  ensureAccountModeration,
  expireAccountLock,
  accountDiscipline,
  pauseMessage,
  startLockExpiry,
} from './account-moderation.js';
import { coursesRouter, ensureCourses } from './courses.js';
import { learningProgressRouter, ensureLearningProgress } from './learning-progress.js';
import { homeworkRouter, ensureHomework } from './homework.js';
import { studyGroupsRouter, ensureStudyGroups } from './study-groups.js';
import { readAvatar, readOwnAvatar, saveAvatar, removeAvatar } from './avatars.js';

const app = express();
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        frameSrc: [
          'https://www.youtube-nocookie.com',
          'https://player.vimeo.com',
          'https://drive.google.com',
        ],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        scriptSrcAttr: ["'none'"],
        upgradeInsecureRequests: null,
      },
    },
    xFrameOptions: { action: 'deny' },
    strictTransportSecurity: process.env.COOKIE_SECURE === 'true' ? undefined : false,
  }),
);
app.use(cookieParser());
app.use((req, res, next) => {
  const id = randomUUID(),
    start = performance.now();
  res.setHeader('X-Request-ID', id);
  if (process.env.HTTP_LOG === 'true')
    res.once('finish', () =>
      console.log(
        JSON.stringify({
          event: 'http.response',
          id,
          method: req.method,
          status: res.statusCode,
          elapsedMs: Math.round(performance.now() - start),
        }),
      ),
    );
  next();
});
const api = express.Router();
api.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
// Separate HTTP namespace and cookie audience. Never route admin sign-in through user API.
api.use(async (req, res, next) => {
  const path = req.path.toLowerCase();
  if (isAdminRequest(req)) {
    if (
      !/^\/account(?:\/|$)|^\/auth\/mfa(?:\/|$)|^\/admin(?:\/|$)|^\/privacy\/admin(?:\/|$)|^\/ledger(?:\/|$)|^\/documents\/\d+\/file\/?$|^\/media\/\d+\/file\/?$|^\/(?:me|logout|dashboard|meta|login|login\/admin)\/?$/.test(
        path,
      )
    )
      throw new HttpError(404, 'Không tìm thấy chức năng quản trị.');
    if (!/^\/(?:login(?:\/admin)?|me|logout|auth\/mfa\/(?:pending|verify|cancel))\/?$/.test(path)) {
      const u = await readUser(req);
      if (!u) throw new HttpError(401, 'Vui lòng đăng nhập quản trị.');
      res.locals.user = u;
    }
  } else if (/^\/login\/admin\/?$/.test(path))
    throw new HttpError(403, 'Dùng cổng đăng nhập quản trị riêng.');
  next();
});
api.use((req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.header('origin');
  const safeOrigins = new Set(
    (process.env.APP_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  if (req.header('sec-fetch-site') === 'cross-site')
    throw new HttpError(403, 'Nguồn gửi không hợp lệ.');
  if (origin && !safeOrigins.has(origin)) {
    try {
      if (new URL(origin).host !== req.header('host')) throw new Error();
    } catch {
      throw new HttpError(403, 'Nguồn gửi không hợp lệ.');
    }
  }
  if (
    ['POST', 'PATCH', 'PUT'].includes(req.method) &&
    Number(req.header('content-length') || 0) > 0 &&
    !req.is('application/json') &&
    !(
      (/^\/tutor\/media-upload(?:\/\d+)?\/?$/.test(req.path) ||
        /^\/bookings\/\d+\/homework\/(?:assignment|submission)\/?$/.test(req.path)) &&
      req.is('application/octet-stream')
    )
  )
    throw new HttpError(415, 'Dữ liệu phải ở định dạng JSON.');
  next();
});
api.use((req, res, next) =>
  express.json({
    limit:
      req.path === '/profile/avatar' || req.path === '/account/avatar'
        ? '720kb'
        : req.path === '/tutor/documents'
          ? '1600kb'
          : req.path === '/google/drive/upload'
            ? '6mb'
            : /^\/tutor\/courses(?:\/\d+)?\/?$/.test(req.path)
              ? '128kb'
              : /^\/(?:conversations|bookings)\/\d+\/attachments\/?$/.test(req.path)
                ? '3mb'
                : '40kb',
  })(req, res, next),
);
const wrap =
  (handler: (req: express.Request, res: express.Response) => unknown): RequestHandler =>
  async (req, res) => {
    const result = await handler(req, res);
    res.json(result);
  };
const user = (r: express.Response) => r.locals.user as User;
const id = (req: express.Request) => idSchema.parse(req.params.id);
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_q, r) => {
    r.status(429).json({ error: 'Quá nhiều lần thử. Vui lòng đợi rồi thử lại.' });
  },
});
const assistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 24,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_q, r) => {
    r.status(429).json({ error: 'Bạn đã gửi quá nhiều yêu cầu.' });
  },
});
api.use(protectAdminScopes);
api.use(securityRouter);
api.use(socialAuthRouter);
api.use(privacyRouter);
api.use(lessonsPlusRouter);
api.use(seriesTrackingRouter);
api.use(trustRouter);
api.use(accountModerationRouter);
api.use(fitRouter);
api.use(personalizationRouter);
api.use(ledgerRouter);
api.use(coursesRouter);
api.use(learningProgressRouter);
api.use(homeworkRouter);
api.use(studyGroupsRouter);
api.get(
  '/health',
  wrap(async () => {
    await db.query('SELECT 1');
    return { ok: true };
  }),
);
api.get('/meta', wrap(getMeta));
api.get(
  '/bookings/hold-policy',
  wrap(() => ({ minutes: holdMinutes, stopAtLessonStart: true })),
);
api.get('/home-stats', wrap(homeStats));
api.get('/me', wrap(readUser));
const email = z
  .string()
  .trim()
  .email()
  .max(255)
  .transform((s) => s.toLowerCase());
api.post(
  '/register',
  limiter,
  wrap(async (q, r) => {
    const p = z
      .object({
        name: clean(100).refine((s) => s.length >= 2),
        email,
        password: z.string().min(8).max(128),
        role: z.enum(['student', 'tutor']),
      })
      .parse(q.body);
    if (await one('SELECT 1 FROM users WHERE Email=?', [p.email]))
      throw new HttpError(409, 'Email này đã được sử dụng.');
    const encoded = await passwordHash(p.password);
    const u = await tx(async (cx) => {
      const result = await write(
        'INSERT INTO users (FullName,Email,PasswordHash,Role) VALUES (?,?,?,?)',
        [p.name, p.email, encoded, p.role],
        cx,
      );
      const uid = result.insertId;
      await write(
        p.role === 'tutor'
          ? 'INSERT INTO tutors (UserID) VALUES (?)'
          : 'INSERT INTO student_profiles (UserID) VALUES (?)',
        [uid],
        cx,
      );
      return { id: uid, name: p.name, email: p.email, role: p.role };
    });
    r.status(201).cookie(cookie, tokenFor(u), { ...cookieOptions, maxAge: 7200000 });
    return u;
  }),
);
api.post(
  ['/login', '/login/:portal'],
  limiter,
  wrap(async (q, r) => {
    const portal = z
      .enum(['student', 'tutor', 'admin'])
      .parse(q.params.portal ?? (isAdminRequest(q) ? 'admin' : 'student'));
    if ((portal === 'admin') !== isAdminRequest(q))
      throw new HttpError(403, 'Cổng đăng nhập không phù hợp.');
    const p = z.object({ email, password: z.string().min(1).max(128) }).parse(q.body);
    const u = await one(
      'SELECT UserID id,FullName name,Email email,PasswordHash encoded,Role role,IsActive active,SessionVersion sessionVersion FROM users WHERE Email=?',
      [p.email],
    );
    if (!u || !(await verifyPassword(p.password, u.encoded)))
      throw new HttpError(401, 'Email hoặc mật khẩu không đúng, hoặc tài khoản đã bị khóa.');
    if (u.role !== portal)
      throw new HttpError(403, 'Vai trò của tài khoản không khớp cổng đăng nhập đã chọn.');
    if (!u.active && (await expireAccountLock(u.id))) {
      const fresh = await one(
        'SELECT IsActive active,SessionVersion sessionVersion FROM users WHERE UserID=?',
        [u.id],
      );
      u.active = fresh?.active;
      u.sessionVersion = fresh?.sessionVersion;
    }
    if (!u.active) {
      const discipline = await accountDiscipline(u.id);
      if (discipline) {
        r.status(423).clearCookie(sessionCookie(q), sessionOptions(q));
        return { error: pauseMessage, discipline };
      }
      throw new HttpError(401, 'Email hoặc mật khẩu không đúng, hoặc tài khoản đã bị khóa.');
    }
    if (u.encoded.startsWith('$2')) await upgradePassword(u.id, p.password, u.encoded);
    const dto: User = { id: u.id, name: u.name, email: u.email, role: u.role };
    const sec = await securityFor(u.id);
    if (
      publicAuth &&
      portal === 'admin' &&
      (!sec?.totp_secret || !sec.password_changed_at || p.password === 'password')
    )
      throw new HttpError(
        403,
        'Quản trị phải đổi mật khẩu và kích hoạt 2FA trong môi trường riêng trước khi công khai.',
      );
    if (sec?.totp_secret) {
      await startMfa(q, r, dto, u.sessionVersion);
      return { mfaRequired: true };
    }
    clearMfa(q, r);
    await record(u.id, 'password_login');
    r.cookie(sessionCookie(q), tokenFor(dto, u.sessionVersion), {
      ...sessionOptions(q),
      maxAge: 7200000,
    });
    return dto;
  }),
);
api.post(
  '/logout',
  wrap((q, r) => {
    r.clearCookie(sessionCookie(q), sessionOptions(q));
    clearMfa(q, r);
    return { ok: true };
  }),
);
api.get(
  '/tutors',
  wrap(async (q) => search(q.query, (await readUser(q))?.id)),
);
api.get(
  '/compare',
  wrap((q) => compareTutors(q.query.ids)),
);
api.get(
  '/tutors/:id',
  wrap(async (q) => tutorDetail(id(q), await readUser(q))),
);
api.post(
  '/recommend',
  assistantLimiter,
  wrap(async (q) => recommendWithFit(q.body ?? {}, await readUser(q))),
);
api.post(
  '/assistant',
  assistantLimiter,
  wrap(async (q) => assistant(q.body, await readUser(q))),
);
api.get(
  '/profile',
  gate(),
  wrap((_q, r) => getProfile(user(r))),
);
api.get('/avatars/:id', async (q, r) => {
  const a = await readAvatar(id(q));
  r.type(a.mime).send(a.payload);
});
api.get('/profile/avatar', gate(), async (_q, r) => {
  const a = await readOwnAvatar(user(r).id);
  r.type(a.mime).send(a.payload);
});
api.post(
  '/profile/avatar',
  gate('student', 'tutor'),
  wrap((q, r) => saveAvatar(user(r).id, q.body)),
);
api.delete(
  '/profile/avatar',
  gate('student', 'tutor'),
  wrap((_q, r) => removeAvatar(user(r).id)),
);

api.patch(
  '/profile',
  gate('student', 'tutor'),
  wrap((q, r) => updateProfile(user(r), q.body)),
);
api.get(
  '/favorites',
  gate('student'),
  wrap((_q, r) => favorites(user(r).id)),
);
api.put(
  '/favorites/:id',
  gate('student'),
  wrap((q, r) => changeFavorite(user(r).id, id(q), true)),
);
api.delete(
  '/favorites/:id',
  gate('student'),
  wrap((q, r) => changeFavorite(user(r).id, id(q), false)),
);
api.get(
  '/calendar/notes',
  gate('student', 'tutor'),
  wrap((q, r) => listNotes(user(r), q.query.month)),
);
api.post(
  '/calendar/notes',
  gate('student', 'tutor'),
  wrap(async (q, r) => {
    const note = await saveNote(user(r), q.body);
    r.status(201);
    return note;
  }),
);
api.patch(
  '/calendar/notes/:id',
  gate('student', 'tutor'),
  wrap((q, r) => saveNote(user(r), q.body, id(q))),
);
api.delete(
  '/calendar/notes/:id',
  gate('student', 'tutor'),
  wrap((q, r) => removeNote(user(r), id(q))),
);
api.get(
  '/bookings/slots',
  wrap((q) => freeSlots(idSchema.parse(q.query.tutorId), q.query.date)),
);
api.get(
  '/bookings',
  gate('student', 'tutor'),
  wrap((q, r) =>
    getBookings(user(r), 250, q.query.id === undefined ? undefined : idSchema.parse(q.query.id)),
  ),
);
api.post(
  '/bookings',
  gate('student'),
  wrap(async (q, r) => {
    const u = user(r);
    const childId = z.number().int().positive().safe().optional().parse(q.body?.childId);
    const item = await tx(async (cx) => {
      const created = await createBookingInTx(u, q.body, cx);
      if (childId) {
        await lockChild(u.id, childId, cx);
        await write(
          'INSERT INTO booking_children (request_id,child_id) VALUES (?,?)',
          [created.id, childId],
          cx,
        );
      }
      return created;
    });
    await attributeFitBooking(u, q.body?.fitToken, item);
    r.status(201);
    return item;
  }),
);
api.patch(
  '/bookings/:id',
  gate('student', 'tutor'),
  wrap(async (q, r) => {
    const x = await updateBooking(user(r), id(q), q.body);
    if (q.body?.action === 'accept') void afterAccepted(id(q));
    return x;
  }),
);
api.post(
  '/bookings/:id/review',
  gate('student'),
  wrap((q, r) => addReview(user(r), id(q), q.body)),
);
api.get(
  '/bookings/:id/reschedules',
  gate('student', 'tutor'),
  wrap((q, r) => rescheduleHistory(user(r), id(q))),
);
api.post(
  '/bookings/:id/reschedules',
  gate('student', 'tutor'),
  wrap(async (q, r) => {
    const item = await propose(user(r), id(q), q.body);
    r.status(201);
    return item;
  }),
);
api.patch(
  '/bookings/:id/reschedules',
  gate('student', 'tutor'),
  wrap((q, r) => resolveProposal(user(r), id(q), q.body)),
);
api.get(
  '/bookings/:id/messages',
  gate('student', 'tutor'),
  wrap((q, r) => getMessages(user(r), id(q))),
);
api.post(
  '/bookings/:id/messages',
  assistantLimiter,
  gate('student', 'tutor'),
  wrap(async (q, r) => {
    const m = await postMessage(user(r), id(q), q.body);
    r.status(201);
    return m;
  }),
);
api.get(
  '/notifications',
  gate(),
  wrap((_q, r) => notices(user(r))),
);
api.patch(
  '/notifications/read-all',
  gate(),
  wrap(async (_q, r) => {
    await write('UPDATE notifications SET IsRead=1 WHERE UserID=?', [user(r).id]);
    return { ok: true };
  }),
);
api.patch(
  '/notifications/:id',
  gate(),
  wrap(async (q, r) => {
    await write('UPDATE notifications SET IsRead=1 WHERE NotificationID=? AND UserID=?', [
      id(q),
      user(r).id,
    ]);
    return { ok: true };
  }),
);
api.use(v3);
api.get(
  '/dashboard',
  gate(),
  wrap((_q, r) => dashboard(user(r))),
);
api.get(
  '/admin/bookings',
  gate('admin'),
  wrap((q, r) =>
    getBookings(user(r), 250, q.query.id === undefined ? undefined : idSchema.parse(q.query.id)),
  ),
);
api.get(
  '/admin/:section',
  gate('admin'),
  wrap((q) => adminList(String(q.params.section))),
);
api.patch(
  '/admin/:section/:id',
  gate('admin'),
  wrap((q, r) => adminUpdate(user(r), String(q.params.section), id(q), q.body)),
);
api.post(
  '/admin/:section',
  gate('admin'),
  wrap((q) => catalogChange(String(q.params.section), 'insert', undefined, q.body)),
);
api.delete(
  '/admin/:section/:id',
  gate('admin'),
  wrap((q) => catalogChange(String(q.params.section), 'delete', id(q))),
);
api.use(paymentsRouter);
api.use((_q, _r, next) => next(new HttpError(404, 'Không tìm thấy chức năng này.')));
app.use('/api', api);
app.use('/admin-api', api);
const assets = resolve(process.env.STATIC_DIR || '../frontend/dist');
if (existsSync(resolve(assets, 'index.html'))) {
  const template = readFileSync(resolve(assets, 'index.html'), 'utf8');
  const attr = (t: string) =>
    t.replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
  app.get('/tutors/:id', async (q, r) => {
    r.set('Cache-Control', 'no-store');
    const id = Number(q.params.id);
    const t =
      Number.isSafeInteger(id) && id > 0
        ? await one(
            "SELECT u.FullName name,t.Headline headline FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",
            [id],
          )
        : null;
    if (!t) {
      r.set('X-Robots-Tag', 'noindex').status(404).type('html').send(template);
      return;
    }
    const desc = String(
      t.headline || 'Xem lịch dạy và đánh giá của gia sư ' + t.name + ' trên LearnBridge.',
    ).slice(0, 160);
    const modified = template
      .replace(/<title>[^<]*<\/title>/, () => '<title>' + attr(t.name) + ' | LearnBridge</title>')
      .replace(
        /<meta\s+name\s*=\s*"description"[^>]*>/i,
        () => '<meta name="description" content="' + attr(desc) + '">',
      );
    r.type('html').send(modified);
  });
  app.get(/^\/(student|tutor|admin|login|register)(?:\/|$)/i, (_q, r) =>
    r
      .set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'private, no-store' })
      .type('html')
      .send(template),
  );
  app.use(express.static(assets));
  app.get('/{*path}', (_q, r) => r.sendFile(resolve(assets, 'index.html')));
}
const errors: ErrorRequestHandler = (err, _q, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error:
        'Dữ liệu không hợp lệ: ' + err.issues.map((e) => e.path.join('.') || 'nội dung').join(', '),
    });
    return;
  }
  if (['ER_DUP_ENTRY', 'ER_ROW_IS_REFERENCED_2', 'ER_LOCK_DEADLOCK'].includes(err?.code)) {
    res
      .status(409)
      .json({ error: 'Dữ liệu đã tồn tại, đang được sử dụng hoặc vừa thay đổi. Hãy tải lại.' });
    return;
  }
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    res.status(err.status || 400).json({ error: 'Nội dung không đọc được hoặc quá dài.' });
    return;
  }
  console.error(
    JSON.stringify({
      event: 'http.error',
      id: res.getHeader('X-Request-ID'),
      code: err?.code || err?.name || 'error',
    }),
  );
  res.status(500).json({ error: 'Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.' });
};
app.use(errors);
const port = Number(process.env.PORT || 3000);
await waitForDatabase(() => db.query('SELECT 1'));
await ensureReschedules();
await ensurePersonalCalendar();
await ensurePayments();
await ensureV3();
await ensureScopedMedia();
await ensurePrivacy();
await ensureCourses();
await ensureLearningProgress();
await ensureHomework();
await ensureStudyGroups();
await ensureLessonsPlus();
await ensureSubjectPricing();
await ensureTrust();
await ensureAccountModeration();
await ensureSocialAuth();
await ensureAccountSecurity();
await ensureFitFeedback();
await ensurePersonalization();
await ensureLedger();
await ensureReminders();
await seedDemoV3();
await ensureBookingHolds();
startBookingHoldWorker();
await migrateLegacyImages();
startPrivacyMaintenance();
startReminderWorker();
startLockExpiry();
const listener = app.listen(port, '0.0.0.0', () => console.log('LearnBridge API port ' + port));
attachChatRealtime(listener);
