import express, { type RequestHandler } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { gate } from './auth.js';
import { one, rows, tx, write } from './db.js';
import type { Criteria, User } from './domain.js';
import type { MustKey } from './matching.js';

type Focus = 'none' | 'ielts';
export type PersonalizationSetting = {
  focus: Focus;
  historyEnabled: boolean;
  collaborativeEnabled: boolean;
};
const defaults: PersonalizationSetting = {
  focus: 'none',
  historyEnabled: false,
  collaborativeEnabled: false,
};
const input = z
  .object({
    focus: z.enum(['none', 'ielts']),
    historyEnabled: z.boolean(),
    collaborativeEnabled: z.boolean().optional(),
  })
  .refine((p) => !p.collaborativeEnabled || p.historyEnabled, {
    message: 'Bật lịch sử cá nhân trước khi bật lọc cộng tác.',
  });
const ttl = 30;
async function sweep() {
  await write('DELETE FROM recommendation_history WHERE ViewDay < UTC_DATE() - INTERVAL 29 DAY');
}
export async function ensurePersonalization() {
  await write(`CREATE TABLE IF NOT EXISTS recommendation_preferences (
   UserID INT NOT NULL PRIMARY KEY, Focus ENUM('none','ielts') NOT NULL DEFAULT 'none',
   UseHistory TINYINT NOT NULL DEFAULT 0,
   CONSTRAINT fk_rec_pref_user FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await write(`CREATE TABLE IF NOT EXISTS recommendation_history (
   UserID INT NOT NULL,TutorID INT NOT NULL,ViewDay DATE NOT NULL,
   PRIMARY KEY(UserID,TutorID,ViewDay), INDEX idx_rec_date(ViewDay),
   CONSTRAINT fk_rec_history_user FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE,
   CONSTRAINT fk_rec_history_tutor FOREIGN KEY(TutorID) REFERENCES tutors(TutorID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await write(`CREATE TABLE IF NOT EXISTS recommendation_collaboration (
   UserID INT NOT NULL PRIMARY KEY, OptedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
   OptedUtcDay DATE NOT NULL,
   CONSTRAINT fk_rec_collab_user FOREIGN KEY(UserID) REFERENCES users(UserID) ON DELETE CASCADE
 ) ENGINE=InnoDB`);
  await sweep();
  const timer = setInterval(
    () => void sweep().catch(() => console.error('recommendation history cleanup unavailable')),
    12 * 60 * 60 * 1000,
  );
  timer.unref();
}
export async function readPersonalSetting(uid: number): Promise<PersonalizationSetting> {
  const r = await one(
    'SELECT p.Focus focus,p.UseHistory historyEnabled,c.UserID IS NOT NULL collaborativeEnabled FROM recommendation_preferences p LEFT JOIN recommendation_collaboration c ON c.UserID=p.UserID WHERE p.UserID=?',
    [uid],
  );
  return r
    ? {
        focus: r.focus,
        historyEnabled: !!r.historyEnabled,
        collaborativeEnabled: !!r.historyEnabled && !!r.collaborativeEnabled,
      }
    : defaults;
}
export async function rememberTutorView(user: User, tutorId: number, cx: PoolConnection) {
  if (user.role !== 'student') return;
  const row = await one(
    'SELECT UseHistory enabled FROM recommendation_preferences WHERE UserID=? FOR UPDATE',
    [user.id],
    cx,
  );
  if (row?.enabled)
    await write(
      'INSERT IGNORE INTO recommendation_history (UserID,TutorID,ViewDay) VALUES (?,?,UTC_DATE())',
      [user.id, tutorId],
      cx,
    );
}
export async function personalizationState(user: User) {
  const [settings, n] = await Promise.all([
    readPersonalSetting(user.id),
    one(
      'SELECT COUNT(*) count FROM recommendation_history WHERE UserID=? AND ViewDay >= UTC_DATE() - INTERVAL 29 DAY',
      [user.id],
    ),
  ]);
  return { ...settings, viewDays: Number(n?.count || 0), retentionDays: ttl };
}
async function savePreferences(user: User, raw: unknown) {
  const p = input.parse(raw);
  await tx(async (cx) => {
    await write(
      'INSERT INTO recommendation_preferences (UserID,Focus,UseHistory) VALUES (?,?,?) ON DUPLICATE KEY UPDATE Focus=?,UseHistory=?',
      [user.id, p.focus, +p.historyEnabled, p.focus, +p.historyEnabled],
      cx,
    );
    if (!p.historyEnabled || p.collaborativeEnabled === false)
      await write('DELETE FROM recommendation_collaboration WHERE UserID=?', [user.id], cx);
    else if (p.collaborativeEnabled)
      await write(
        'INSERT IGNORE INTO recommendation_collaboration (UserID,OptedUtcDay) VALUES (?,UTC_DATE())',
        [user.id],
        cx,
      );
    if (!p.historyEnabled) {
      await write('DELETE FROM recommendation_history WHERE UserID=?', [user.id], cx);
      await write('DELETE FROM tutor_views WHERE UserID=?', [user.id], cx);
    }
  });
  return personalizationState(user);
}
async function clearViews(user: User) {
  return tx(async (cx) => {
    await one(
      'SELECT UserID FROM recommendation_preferences WHERE UserID=? FOR UPDATE',
      [user.id],
      cx,
    );
    await write('DELETE FROM recommendation_history WHERE UserID=?', [user.id], cx);
    await write('DELETE FROM tutor_views WHERE UserID=?', [user.id], cx);
    return { cleared: true, viewDays: 0 };
  });
}
const wrap =
  (h: (q: express.Request, r: express.Response) => unknown): RequestHandler =>
  async (q, r) => {
    r.json(await h(q, r));
  };
const limiter = rateLimit({
  windowMs: 60_000,
  limit: 24,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
export const personalizationRouter = express.Router();
const student = gate('student'),
  account = (r: express.Response) => r.locals.user as User;
personalizationRouter.get(
  '/preferences/recommendations',
  student,
  wrap((_q, r) => personalizationState(account(r))),
);
personalizationRouter.put(
  '/preferences/recommendations',
  student,
  limiter,
  wrap((q, r) => savePreferences(account(r), q.body)),
);
personalizationRouter.delete(
  '/preferences/recommendations/views',
  student,
  limiter,
  wrap((_q, r) => clearViews(account(r))),
);

import type { InterestAnchor } from './interest-model.js';
export type { InterestAnchor } from './interest-model.js';
type AnchorRow = { id: number; saved: number; mode: string };
export async function loadInterestAnchors(uid: number): Promise<InterestAnchor[]> {
  const seed = await rows<AnchorRow>(
    `SELECT t.TutorID id, MAX(x.saved) saved,t.TeachingMode mode FROM
   (SELECT TutorID,1 saved,CreatedAt sourceDay FROM favorites WHERE UserID=?
    UNION ALL
    SELECT TutorID,0 saved,MAX(ViewDay) sourceDay FROM recommendation_history
      WHERE UserID=? AND ViewDay>=UTC_DATE()-INTERVAL 29 DAY GROUP BY TutorID HAVING COUNT(*)>=2) x
   JOIN tutors t ON t.TutorID=x.TutorID JOIN users u ON u.UserID=t.UserID
   WHERE t.Status='approved' AND u.IsActive=1
   GROUP BY t.TutorID,t.TeachingMode ORDER BY saved DESC,MAX(x.sourceDay) DESC,t.TutorID LIMIT 20`,
    [uid, uid],
  );
  if (!seed.length) return [];
  const keys = seed.map((s) => s.id),
    where = ' WHERE TutorID IN (' + keys.map(() => '?').join(',') + ')';
  const [subjects, grades] = await Promise.all([
    rows('SELECT TutorID id,SubjectID subject FROM tutor_subjects' + where, keys),
    rows('SELECT TutorID id,GradeID grade FROM tutor_grades' + where, keys),
  ]);
  return seed.map((x) => ({
    id: x.id,
    saved: !!x.saved,
    mode: x.mode,
    subjectIds: subjects.filter((s) => s.id === x.id).map((s) => s.subject),
    gradeIds: grades.filter((g) => g.id === x.id).map((g) => g.grade),
  }));
}
export { similarity } from './interest-model.js';
export { orderRecommendation, type RankContext } from './recommendation-engine.js';

// Keep exact eligibility ahead of popular results in the bounded shortlist.
// The authoritative in-memory required check still runs after enrichment.
import { displayedPriceSql } from './subject-pricing.js';
export function eligibleOrder(c: Criteria, must: MustKey[]) {
  const conditions: string[] = [],
    args: (number | string)[] = [];
  function add(k: MustKey, sql: string, params: (number | string)[]) {
    if (must.includes(k)) {
      conditions.push(sql);
      args.push(...params);
    }
  }
  if (c.subjectIds?.length)
    add(
      'subject',
      'EXISTS(SELECT 1 FROM tutor_subjects ts WHERE ts.TutorID=t.TutorID AND ts.SubjectID IN (' +
        c.subjectIds.map(() => '?').join(',') +
        '))',
      c.subjectIds,
    );
  if (c.gradeId)
    add('grade', 'EXISTS(SELECT 1 FROM tutor_grades g WHERE g.TutorID=t.TutorID AND g.GradeID=?)', [
      c.gradeId,
    ]);
  if (c.mode && c.mode !== 'both') add('mode', "t.TeachingMode IN (?, 'both')", [c.mode]);
  if (c.city) add('city', 't.City=?', [c.city]);
  if (c.budget) {
    const rate = displayedPriceSql(c.subjectIds, true);
    add('budget', rate + '>0 AND ' + rate + '<=?', [c.budget]);
  }
  if (c.availability?.length)
    add(
      'availability',
      'EXISTS(SELECT 1 FROM tutor_availability a WHERE a.TutorID=t.TutorID AND (' +
        c.availability.map(() => '(a.DayOfWeek=? AND a.Slot=?)').join(' OR ') +
        '))',
      c.availability.flatMap((a) => [a.day, a.slot]),
    );
  return {
    sql: conditions.length ? 'CASE WHEN ' + conditions.join(' AND ') + ' THEN 0 ELSE 1 END,' : '',
    args,
  };
}
