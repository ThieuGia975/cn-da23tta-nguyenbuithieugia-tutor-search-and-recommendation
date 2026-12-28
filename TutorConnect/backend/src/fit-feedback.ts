import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import express, { type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { gate, secret } from './auth.js';
import { criteriaSchema, idSchema, recommendCore } from './catalog.js';
import { one, rows, tx, write } from './db.js';
import { HttpError, type User } from './domain.js';

import {
  orderRecommendation,
  recommendationEngine,
  type RankContext,
} from './recommendation-engine.js';
export const FIT_REASONS = ['price', 'schedule', 'style', 'location', 'other'] as const;
type FitReason = (typeof FIT_REASONS)[number];
const reasonSchema = z.enum(FIT_REASONS);
const adjustment = 15;
// This stores a private enum, not the original query, a student's name, or free text.
const feedbackState = (uid: number) =>
  rows<{ tutorId: number; reason: FitReason }>(
    'SELECT TutorID tutorId,Reason reason FROM fit_feedback WHERE UserID=? ORDER BY TutorID',
    [uid],
  );
const feedbackList = (uid: number) =>
  rows<{ tutorId: number; reason: FitReason; name: string | null }>(
    `SELECT f.TutorID tutorId,f.Reason reason,
 CASE WHEN t.Status='approved' AND u.IsActive=1 THEN u.FullName ELSE NULL END AS name
 FROM fit_feedback f JOIN tutors t ON t.TutorID=f.TutorID JOIN users u ON u.UserID=t.UserID
 WHERE f.UserID=? ORDER BY f.TutorID`,
    [uid],
  );
const getConsent = (uid: number, cx?: PoolConnection, lock = false) =>
  one<{ version: string }>(
    'SELECT ConsentKey version FROM fit_consents WHERE UserID=?' + (lock ? ' FOR UPDATE' : ''),
    [uid],
    cx,
  );

async function clearExpired() {
  await write('DELETE FROM fit_impressions WHERE ExposureDay < (UTC_DATE() - INTERVAL 44 DAY)');
}
export async function ensureFitFeedback() {
  await write(`CREATE TABLE IF NOT EXISTS fit_feedback (
  UserID INT NOT NULL, TutorID INT NOT NULL, Reason ENUM('price','schedule','style','location','other') NOT NULL,
  PRIMARY KEY(UserID,TutorID),
  CONSTRAINT fk_fit_feedback_user FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE,
  CONSTRAINT fk_fit_feedback_tutor FOREIGN KEY(TutorID) REFERENCES tutors(TutorID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await write(`CREATE TABLE IF NOT EXISTS fit_consents (
  UserID INT NOT NULL PRIMARY KEY, ConsentKey CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  CONSTRAINT fk_fit_consent_user FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await write(`CREATE TABLE IF NOT EXISTS fit_impressions (
  UserID INT NOT NULL,TutorID INT NOT NULL,ExposureDay DATE NOT NULL,ExposedAt DATETIME NOT NULL,
  AttributedRequestID INT NULL,
  PRIMARY KEY(UserID,TutorID,ExposureDay),INDEX idx_fit_impressions_day(ExposureDay),
  UNIQUE KEY uq_fit_request(AttributedRequestID),
  CONSTRAINT fk_fit_exposure_consent FOREIGN KEY(UserID) REFERENCES fit_consents(UserID) ON DELETE CASCADE,
  CONSTRAINT fk_fit_exposure_tutor FOREIGN KEY(TutorID) REFERENCES tutors(TutorID) ON DELETE CASCADE,
  CONSTRAINT fk_fit_exposure_request FOREIGN KEY(AttributedRequestID) REFERENCES tutor_requests(RequestID) ON DELETE SET NULL
 ) ENGINE=InnoDB`);
  await clearExpired();
  const timer = setInterval(
    () => void clearExpired().catch(() => console.error('fit impression retention cleanup failed')),
    60 * 60 * 1000,
  );
  timer.unref();
}

export function applyFitFeedback<
  T extends { id: number; score: number; rankContext?: RankContext },
>(items: T[], signals: Map<number, FitReason>) {
  return signals.size
    ? orderRecommendation(items, (t) => (signals.has(t.id) ? adjustment : 0))
    : items;
}
const dayNow = () => new Date().toISOString().slice(0, 10);
function signature(uid: number, tid: number, version: string, day: string) {
  return createHmac('sha256', secret)
    .update('tc31-fit-impression:v1|' + uid + '|' + tid + '|' + version + '|' + day)
    .digest('base64url');
}
function tokenFor(uid: number, tid: number, version: string, day: string) {
  return day + '.' + signature(uid, tid, version, day);
}
function validDay(raw: unknown, uid: number, tid: number, version: string, maxDays: number) {
  if (typeof raw !== 'string' || !/^\d{4}-\d\d-\d\d\.[A-Za-z0-9_-]{43}$/.test(raw)) return;
  const [day, submitted] = raw.split('.');
  const now = Date.parse(dayNow() + 'T00:00:00Z'),
    at = Date.parse(day + 'T00:00:00Z'),
    days = (now - at) / 86400000;
  if (!Number.isFinite(days) || days < 0 || days > maxDays) return;
  if (!timingSafeEqual(Buffer.from(submitted), Buffer.from(signature(uid, tid, version, day))))
    return;
  return day;
}

export async function recommendWithFit(raw: unknown, user: User | null) {
  const criteria = criteriaSchema.parse(raw);
  const discoverInterests =
    !!raw &&
    typeof raw === 'object' &&
    'discoverInterests' in raw &&
    raw.discoverInterests === true;
  const rankingMode = z
    .object({ rankingMode: z.enum(['hybrid', 'criteria']).optional() })
    .parse(raw).rankingMode;
  const result = await recommendCore(criteria, user, { discoverInterests, rankingMode });
  if (user?.role !== 'student')
    return {
      ...result,
      total: result.items.length,
      items: result.items
        .slice(0, 12)
        .map(({ rankContext, ...item }) => ({
          ...item,
          rankExplanation: recommendationEngine.explain({ ...item, rankContext }),
        })),
    };
  const [feedback, consent] = await Promise.all([
    result.rankingMode === 'hybrid' ? feedbackState(user.id) : Promise.resolve([]),
    getConsent(user.id),
  ]);
  const signals = new Map(
    result.rankingMode === 'hybrid' ? feedback.map((f) => [f.tutorId, f.reason]) : [],
  );
  const ranked = applyFitFeedback(result.items, signals);
  const day = dayNow();
  return {
    ...result,
    total: result.items.length,
    items: ranked.slice(0, 12).map(({ rankContext, ...t }) => ({
      ...t,
      rankExplanation: recommendationEngine.explain(
        { ...t, rankContext },
        signals.has(t.id) ? adjustment : 0,
      ),
      ...(signals.has(t.id) ? { fitFeedback: { reason: signals.get(t.id), adjustment } } : {}),
      ...(consent && result.rankingMode === 'hybrid'
        ? { fitToken: tokenFor(user.id, t.id, consent.version, day) }
        : {}),
    })),
    fit: { consent: !!consent, adjustment },
  };
}

async function recordImpression(user: User, raw: unknown) {
  const { tutorId, token } = z.object({ tutorId: idSchema, token: z.string().max(54) }).parse(raw);
  return tx(async (cx) => {
    const consent = await getConsent(user.id, cx, true);
    if (!consent) return { recorded: false };
    const day = validDay(token, user.id, tutorId, consent.version, 0);
    if (!day) return { recorded: false };
    const current = await one(
      "SELECT t.TutorID FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",
      [tutorId],
      cx,
    );
    if (!current) return { recorded: false };
    await write(
      'INSERT INTO fit_impressions (UserID,TutorID,ExposureDay,ExposedAt) VALUES (?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE ExposedAt=ExposedAt',
      [user.id, tutorId, day],
      cx,
    );
    return { recorded: true };
  });
}

export async function attributeFitBooking(user: User, token: unknown, item: Record<string, any>) {
  if (user.role !== 'student' || typeof token !== 'string' || token.length !== 54) return;
  const tutorId = Number(item.tutorId),
    id = Number(item.id);
  if (!Number.isSafeInteger(tutorId) || tutorId <= 0 || !Number.isSafeInteger(id) || id <= 0)
    return;
  try {
    await tx(async (cx) => {
      const consent = await getConsent(user.id, cx, true);
      if (!consent) return;
      const day = validDay(token, user.id, tutorId, consent.version, 7);
      if (!day) return;
      // Direct path from a registered impression to the first successfully submitted
      // booking, within seven days, never infer attribution from unrelated browsing.
      await write(
        `UPDATE fit_impressions f JOIN tutor_requests r ON r.RequestID=? AND r.StudentUserID=f.UserID AND r.TutorID=f.TutorID
      SET f.AttributedRequestID=? WHERE f.UserID=? AND f.TutorID=? AND f.ExposureDay=? AND f.AttributedRequestID IS NULL
      AND f.ExposedAt>= (UTC_TIMESTAMP() - INTERVAL 7 DAY)`,
        [id, id, user.id, tutorId, day],
        cx,
      );
    });
  } catch {
    console.error('fit booking attribution unavailable');
  }
}

async function metrics() {
  const aggregates = await one(`SELECT
  DATE_FORMAT(UTC_DATE() - INTERVAL 37 DAY,'%Y-%m-%d') matureStart,
  DATE_FORMAT(UTC_DATE() - INTERVAL 8 DAY,'%Y-%m-%d') matureEnd,
  DATE_FORMAT(UTC_DATE() - INTERVAL 7 DAY,'%Y-%m-%d') recentStart,
  DATE_FORMAT(UTC_DATE(),'%Y-%m-%d') recentEnd,
  COALESCE(SUM(f.ExposureDay < UTC_DATE() - INTERVAL 7 DAY),0) displayMature,
  COALESCE(SUM(f.ExposureDay < UTC_DATE() - INTERVAL 7 DAY AND r.RequestID IS NOT NULL),0) requestMature,
  COALESCE(SUM(f.ExposureDay < UTC_DATE() - INTERVAL 7 DAY AND r.Status='completed'),0) completeMature,
  COALESCE(SUM(f.ExposureDay >= UTC_DATE() - INTERVAL 7 DAY),0) displayRecent,
  COALESCE(SUM(f.ExposureDay >= UTC_DATE() - INTERVAL 7 DAY AND r.RequestID IS NOT NULL),0) requestRecent,
  COALESCE(SUM(f.ExposureDay >= UTC_DATE() - INTERVAL 7 DAY AND r.Status='completed'),0) completeRecent
  FROM fit_impressions f LEFT JOIN tutor_requests r ON r.RequestID=f.AttributedRequestID
  WHERE f.ExposureDay BETWEEN (UTC_DATE() - INTERVAL 37 DAY) AND UTC_DATE()`);
  const group = (which: 'Mature' | 'Recent') => ({
    from: aggregates?.[which.toLowerCase() + 'Start'],
    through: aggregates?.[which.toLowerCase() + 'End'],
    impressions: Number(aggregates?.['display' + which] || 0),
    requested: Number(aggregates?.['request' + which] || 0),
    completed: Number(aggregates?.['complete' + which] || 0),
  });
  return {
    mature: group('Mature'),
    recent: group('Recent'),
    timezone: 'UTC',
    attributionDays: 7,
    retentionDays: 45,
  };
}

const wrap =
  (h: (q: express.Request, r: express.Response) => unknown): RequestHandler =>
  async (q, r) => {
    r.json(await h(q, r));
  };
const me = (r: express.Response) => r.locals.user as User;
const student = gate('student');
const fitLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 72,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_q, r) => {
    r.status(429).json({ error: 'Bạn đã gửi quá nhiều thao tác với kết quả gợi ý.' });
  },
});
export const fitRouter = express.Router();
fitRouter.get(
  '/fit',
  student,
  wrap(async (_q, r) => {
    const u = me(r),
      [feedback, consent] = await Promise.all([feedbackList(u.id), getConsent(u.id)]);
    return { consent: !!consent, feedback };
  }),
);
fitRouter.put(
  '/fit/consent',
  student,
  fitLimit,
  wrap(async (q, r) => {
    const { enabled } = z.object({ enabled: z.boolean() }).parse(q.body),
      u = me(r);
    if (enabled)
      await write('INSERT IGNORE INTO fit_consents (UserID,ConsentKey) VALUES (?,?)', [
        u.id,
        randomBytes(16).toString('hex'),
      ]);
    // FK cascade purges this account's past impressions and request links.
    else await write('DELETE FROM fit_consents WHERE UserID=?', [u.id]);
    return { consent: enabled };
  }),
);
fitRouter.put(
  '/fit/feedback/:id',
  student,
  fitLimit,
  wrap(async (q, r) => {
    const userId = me(r).id,
      tutorId = idSchema.parse(q.params.id),
      { reason } = z.object({ reason: reasonSchema }).parse(q.body);
    if (
      !(await one(
        "SELECT t.TutorID FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",
        [tutorId],
      ))
    )
      throw new HttpError(404, 'Không tìm thấy gia sư đang hoạt động.');
    await write(
      'INSERT INTO fit_feedback (UserID,TutorID,Reason) VALUES (?,?,?) ON DUPLICATE KEY UPDATE Reason=?',
      [userId, tutorId, reason, reason],
    );
    return { tutorId, reason };
  }),
);
fitRouter.delete(
  '/fit/feedback/:id',
  student,
  fitLimit,
  wrap(async (q, r) => {
    const tutorId = idSchema.parse(q.params.id);
    await write('DELETE FROM fit_feedback WHERE UserID=? AND TutorID=?', [me(r).id, tutorId]);
    return { tutorId, removed: true };
  }),
);
fitRouter.post(
  '/fit/impressions',
  student,
  fitLimit,
  wrap((q, r) => recordImpression(me(r), q.body)),
);
fitRouter.get(
  '/admin/fit-metrics',
  gate('admin'),
  wrap(() => metrics()),
);
