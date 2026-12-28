import { z } from 'zod';
import { getAvatarUrl } from './avatars.js';
import { one, rows, write, tx } from './db.js';
import {
  SCORE_NOTE,
  explain,
  mustLabel,
  normalizeMust,
  provided,
  relaxations,
  splitByMust,
  type MustKey,
} from './matching.js';
import {
  HttpError,
  normalize,
  slots,
  cityList,
  type Criteria,
  type Ranking,
  type Tutor,
  type User,
} from './domain.js';
import {
  loadInterestAnchors,
  orderRecommendation,
  readPersonalSetting,
  rememberTutorView,
  similarity,
} from './personalization.js';
import { collaborativeSignals, type CollaborativeStatus } from './collaborative.js';
import { examIntent, examAffinity } from './tutor-intent.js';
import { recommendationEngine, historyWeight, type RankingMode } from './recommendation-engine.js';
export const idSchema = z.coerce.number().int().min(1).max(2147483647);
export const modeSchema = z.enum(['online', 'offline', 'both']);
export const sl = z.object({ day: z.number().int().min(2).max(8), slot: z.enum(slots) });
export const ids = z
  .array(idSchema)
  .max(30)
  .transform((x) => [...new Set(x)]);
const schedule = z
  .array(sl)
  .max(21)
  .transform((a) => [...new Map(a.map((s) => [s.day + '-' + s.slot, s])).values()]);
export const clean = (max: number) => z.string().trim().max(max);
export const criteriaSchema = z.object({
  subjectIds: ids.optional(),
  gradeId: idSchema.optional(),
  city: clean(100).optional(),
  mode: modeSchema.optional(),
  budget: z.number().int().min(0).max(100000000).optional(),
  availability: schedule.optional(),
  goal: clean(500).optional(),
  must: z.array(z.string().max(20)).max(8).optional(),
});
import {
  tutorProjection as base,
  enrichTutors as enrich,
  TutorCandidateRepository,
  RECOMMENDATION_POOL_LIMIT,
} from './tutor-repository.js';
import { displayedPriceSql, tutorPrice } from './subject-pricing.js';
export { enrichTutors as enrich } from './tutor-repository.js';
const marks = (n: number) => Array(n).fill('?').join(',');
export async function getMeta() {
  const [subjects, grades] = await Promise.all([
    rows(
      "SELECT s.SubjectID id,s.SubjectName name,s.Icon icon,(SELECT COUNT(*) FROM tutor_subjects ts JOIN tutors t ON ts.TutorID=t.TutorID JOIN users u ON t.UserID=u.UserID WHERE ts.SubjectID=s.SubjectID AND t.Status='approved' AND u.IsActive=1) tutorCount FROM subjects s ORDER BY s.SubjectID",
    ),
    rows(
      'SELECT GradeID id,GradeName name,GradeGroup AS `group` FROM grade_levels ORDER BY SortOrder,GradeID',
    ),
  ]);
  return { subjects, grades, cities: cityList };
}
const querySchema = z.object({
  q: clean(100).optional(),
  subjectId: idSchema.optional(),
  gradeId: idSchema.optional(),
  city: clean(100).optional(),
  mode: modeSchema.optional(),
  minPrice: z.coerce.number().int().min(0).max(100000000).optional(),
  maxPrice: z.coerce.number().int().min(0).max(100000000).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  minExperience: z.coerce.number().int().min(0).max(70).optional(),
  sort: z.enum(['rating', 'price_asc', 'price_desc', 'experience', 'relevance']).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
});
export async function search(raw: unknown, uid?: number) {
  const q = querySchema.parse(raw),
    feeSql = displayedPriceSql(q.subjectId ? [q.subjectId] : []),
    where = ["t.Status='approved' AND u.IsActive=1"],
    args: (string | number)[] = [];
  function add(k: string, ...v: (string | number)[]) {
    where.push(k);
    args.push(...v);
  }
  if (q.q) {
    const v = '%' + q.q + '%';
    add(
      '(u.FullName LIKE ? OR t.Headline LIKE ? OR t.Bio LIKE ? OR EXISTS(SELECT 1 FROM tutor_subjects ts JOIN subjects s ON s.SubjectID=ts.SubjectID WHERE ts.TutorID=t.TutorID AND s.SubjectName LIKE ?))',
      v,
      v,
      v,
      v,
    );
  }
  if (q.subjectId)
    add(
      'EXISTS(SELECT 1 FROM tutor_subjects ts WHERE ts.TutorID=t.TutorID AND ts.SubjectID=?)',
      q.subjectId,
    );
  if (q.gradeId)
    add(
      'EXISTS(SELECT 1 FROM tutor_grades tg WHERE tg.TutorID=t.TutorID AND tg.GradeID=?)',
      q.gradeId,
    );
  if (q.city) add('t.City=?', q.city);
  if (q.mode && q.mode !== 'both') add("t.TeachingMode IN (?, 'both')", q.mode);
  if (q.minPrice) add(feeSql + '>=?', q.minPrice);
  if (q.maxPrice) add(feeSql + '>0 AND ' + feeSql + '<=?', q.maxPrice);
  if (q.minPrice && q.maxPrice && q.minPrice > q.maxPrice)
    throw new HttpError(400, 'Học phí tối thiểu không được lớn hơn tối đa.');
  if (q.minRating) add('t.AvgRating>=?', q.minRating);
  if (q.minExperience) add('t.ExperienceYears>=?', q.minExperience);
  const w = ' WHERE ' + where.join(' AND ');
  const total = Number(
      (await one('SELECT COUNT(*) n FROM tutors t JOIN users u ON u.UserID=t.UserID' + w, args))
        ?.n || 0,
    ),
    pages = Math.max(1, Math.ceil(total / 10)),
    page = Math.min(q.page || 1, pages);
  const order = {
    rating: 't.AvgRating DESC,t.ReviewCount DESC',
    price_asc: '(' + feeSql + '=0) ASC,' + feeSql + ' ASC',
    price_desc: feeSql + ' DESC',
    experience: 't.ExperienceYears DESC',
    relevance: 't.AvgRating DESC,t.ReviewCount DESC',
  }[q.sort || 'relevance'];
  return {
    items: await enrich(
      await rows(base + w + ' ORDER BY ' + order + ', t.TutorID LIMIT 10 OFFSET ?', [
        ...args,
        (page - 1) * 10,
      ]),
      uid,
    ).then((items) => (q.subjectId ? items.map((t) => tutorPrice(t, [q.subjectId!])) : items)),
    total,
    page,
    pages,
  };
}
export async function compareTutors(raw: unknown) {
  const input = z
    .string()
    .regex(/^\d+(,\d+){0,2}$/)
    .parse(raw);
  const selected = [...new Set(input.split(',').map((x) => idSchema.parse(x)))];
  const result = await enrich(
    await rows(
      base +
        " WHERE t.Status='approved' AND u.IsActive=1 AND t.TutorID IN (" +
        marks(selected.length) +
        ')',
      selected,
    ),
  );
  const byId = new Map(result.map((r) => [r.id, r]));
  return {
    items: selected.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])),
    missingIds: selected.filter((id) => !byId.has(id)),
  };
}
export async function tutorDetail(id: number, user: User | null) {
  const r = await one(base + ' WHERE t.TutorID=? AND u.IsActive=1', [id]);
  if (!r || (r.Status !== 'approved' && user?.role !== 'admin' && user?.id !== r.UserID))
    throw new HttpError(404, 'Không tìm thấy gia sư.');
  if (user?.role === 'student' && r.Status === 'approved')
    await tx(async (cx) => {
      await rememberTutorView(user, id, cx);
      await write('UPDATE tutors SET ViewCount=ViewCount+1 WHERE TutorID=?', [id], cx);
    });
  const [t] = await enrich([r], user?.id);
  const reviewItems = await rows(
    'SELECT r.ReviewID id,u.FullName name,r.Rating rating,r.Comment comment,r.CreatedAt createdAt,m.SubjectName subjectName,q.LessonDate lessonDate FROM reviews r JOIN users u ON u.UserID=r.StudentUserID JOIN tutor_requests q ON q.RequestID=r.RequestID JOIN subjects m ON m.SubjectID=q.SubjectID WHERE r.TutorID=? AND r.IsVisible=1 ORDER BY r.ReviewID DESC LIMIT 30',
    [id],
  );
  const extra = await one(
    'SELECT Occupation,TeachingMethod,Achievements FROM tutors WHERE TutorID=?',
    [id],
  );
  return {
    ...t,
    isOwn: user?.role === 'tutor' && user.id === r.UserID,
    occupation: extra?.Occupation || '',
    teachingMethod: extra?.TeachingMethod || '',
    achievements: extra?.Achievements || '',
    reviewItems: reviewItems.map((x) => ({
      ...x,
      lessonDate: x.lessonDate ? String(x.lessonDate).slice(0, 10) : null,
    })),
  };
}
export async function favorites(uid: number) {
  return enrich(
    await rows(
      base +
        " JOIN favorites f ON f.TutorID=t.TutorID WHERE f.UserID=? AND t.Status='approved' AND u.IsActive=1 ORDER BY f.CreatedAt DESC LIMIT 100",
      [uid],
    ),
    uid,
  );
}
export async function changeFavorite(uid: number, id: number, add: boolean) {
  if (add) {
    const result = await write(
      "INSERT IGNORE INTO favorites (UserID,TutorID) SELECT ?,t.TutorID FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.TutorID=? AND t.Status='approved' AND u.IsActive=1",
      [uid, id],
    );
    if (
      !result.affectedRows &&
      !(await one('SELECT 1 FROM favorites WHERE UserID=? AND TutorID=?', [uid, id]))
    )
      throw new HttpError(404, 'Không tìm thấy gia sư.');
  } else await write('DELETE FROM favorites WHERE UserID=? AND TutorID=?', [uid, id]);
  return { favorite: add };
}
export async function getProfile(user: User) {
  const contact = await one('SELECT Phone phone FROM users WHERE UserID=?', [user.id]);
  const avatar = (await getAvatarUrl(user.id)) ? '/api/profile/avatar' : null;
  const baseProfile = {
    avatar,
    name: user.name,
    email: user.email,
    phone: contact?.phone || '',
    city: '',
    district: '',
    mode: 'both',
    subjectIds: [] as number[],
    gradeIds: [] as number[],
    gradeId: null as number | null,
    budget: 0,
    goal: '',
    goals: [] as string[],
    headline: '',
    bio: '',
    education: '',
    price: 0,
    experience: 0,
    availability: [] as { day: number; slot: string }[],
    status: '',
  };
  if (user.role === 'student') {
    const p = await one('SELECT * FROM student_profiles WHERE UserID=?', [user.id]);
    const [subjects, availability] = await Promise.all([
      rows('SELECT SubjectID id FROM student_subjects WHERE UserID=? ORDER BY SubjectID', [
        user.id,
      ]),
      rows<{ day: number; slot: string }>(
        'SELECT DayOfWeek day,Slot slot FROM student_availability WHERE UserID=? ORDER BY DayOfWeek,Slot',
        [user.id],
      ),
    ]);
    return {
      ...baseProfile,
      city: p?.City || '',
      district: p?.District || '',
      mode: p?.PreferredMode || 'both',
      gradeId: p?.GradeID || null,
      budget: Number(p?.BudgetMax || 0),
      goal: p?.Goals || '',
      subjectIds: subjects.map((x) => x.id),
      availability,
    };
  }
  if (user.role === 'tutor') {
    const r = await one(base + ' WHERE t.UserID=?', [user.id]);
    if (!r) throw new HttpError(404, 'Không có hồ sơ gia sư.');
    const [t] = await enrich([r]);
    return {
      ...baseProfile,
      ...t,
      price: Number(r.HourlyRate),
      avatar,
      status: r.Status,
      occupation: r.Occupation || '',
      teachingMethod: r.TeachingMethod || '',
      achievements: r.Achievements || '',
      reviewNote: r.ReviewNote || '',
    };
  }
  return baseProfile;
}
const profileInput = z.object({
  name: clean(100)
    .refine((s) => s.length >= 2)
    .optional(),
  phone: clean(20)
    .refine((s) => !s || /^[+0-9 .()-]{8,20}$/.test(s))
    .optional(),
  city: clean(100).optional(),
  district: clean(100).optional(),
  mode: modeSchema.optional(),
  subjectIds: ids.optional(),
  subjectRates: z
    .array(
      z.object({ subjectId: idSchema, rate: z.number().int().min(1000).max(100000000).nullable() }),
    )
    .max(30)
    .optional(),
  gradeIds: ids.optional(),
  gradeId: idSchema.nullish(),
  budget: z.number().int().min(0).max(100000000).optional(),
  goal: clean(500).optional(),
  goals: z
    .array(clean(100).refine((s) => !s.includes('|')))
    .max(10)
    .optional(),
  headline: clean(200).optional(),
  bio: clean(4000).optional(),
  occupation: clean(120).optional(),
  teachingMethod: clean(2000).optional(),
  achievements: clean(2000).optional(),
  education: clean(200).optional(),
  price: z.number().int().min(0).max(100000000).optional(),
  experience: z.number().int().min(0).max(70).optional(),
  availability: schedule.optional(),
});
export async function updateProfile(user: User, raw: unknown) {
  const p = profileInput.parse(raw);
  await tx(async (cx) => {
    const tutor = user.role === 'tutor',
      owner = tutor ? 'TutorID' : 'UserID';
    const ma = tutor ? 'tutor' : 'student';
    const id = tutor
      ? (await one('SELECT TutorID id FROM tutors WHERE UserID=? FOR UPDATE', [user.id], cx))?.id
      : user.id;
    if (!id) throw new HttpError(404, 'Không có hồ sơ.');
    await write(
      'UPDATE users SET FullName=COALESCE(?,FullName), Phone=COALESCE(?,Phone) WHERE UserID=?',
      [p.name ?? null, p.phone ?? null, user.id],
      cx,
    );
    const exists = async (table: string, column: string, values: number[]) => {
      if (
        values.length &&
        (
          await rows(
            'SELECT ' +
              column +
              ' FROM ' +
              table +
              ' WHERE ' +
              column +
              ' IN (' +
              marks(values.length) +
              ')',
            values,
            cx,
          )
        ).length !== values.length
      )
        throw new HttpError(400, 'Môn học hoặc cấp lớp không tồn tại.');
    };
    if (p.subjectIds) await exists('subjects', 'SubjectID', p.subjectIds);
    if (tutor && p.gradeIds) await exists('grade_levels', 'GradeID', p.gradeIds);
    if (!tutor && p.gradeId) await exists('grade_levels', 'GradeID', [p.gradeId]);
    const sync = async (table: string, column: string, values: number[]) => {
      await write('DELETE FROM ' + table + ' WHERE ' + owner + '=?', [id], cx);
      for (const v of values)
        await write(
          'INSERT INTO ' + table + ' (' + owner + ',' + column + ') VALUES (?,?)',
          [id, v],
          cx,
        );
    };
    if (tutor && p.subjectIds) {
      const current = await rows<{ id: number }>(
        'SELECT SubjectID id FROM tutor_subjects WHERE TutorID=?',
        [id],
        cx,
      );
      const kept = new Set(p.subjectIds);
      for (const x of current)
        if (!kept.has(x.id))
          await write('DELETE FROM tutor_subjects WHERE TutorID=? AND SubjectID=?', [id, x.id], cx);
      for (const subjectId of p.subjectIds)
        if (!current.some((x) => x.id === subjectId))
          await write(
            'INSERT INTO tutor_subjects(TutorID,SubjectID) VALUES (?,?)',
            [id, subjectId],
            cx,
          );
    } else if (p.subjectIds) await sync(ma + '_subjects', 'SubjectID', p.subjectIds);
    if (tutor && p.subjectRates) {
      const subjects = new Set(
        (
          await rows<{ id: number }>(
            'SELECT SubjectID id FROM tutor_subjects WHERE TutorID=?',
            [id],
            cx,
          )
        ).map((x) => x.id),
      );
      if (
        new Set(p.subjectRates.map((x) => x.subjectId)).size !== p.subjectRates.length ||
        p.subjectRates.some((x) => !subjects.has(x.subjectId))
      )
        throw new HttpError(400, 'Chỉ đặt học phí một lần cho mỗi môn đang dạy.');
      for (const x of p.subjectRates)
        await write(
          'UPDATE tutor_subjects SET HourlyRate=? WHERE TutorID=? AND SubjectID=?',
          [x.rate, id, x.subjectId],
          cx,
        );
    }
    if (!tutor && p.subjectRates) throw new HttpError(403, 'Chỉ gia sư được đặt học phí theo môn.');
    if (tutor && p.gradeIds) await sync('tutor_grades', 'GradeID', p.gradeIds);
    if (p.availability) {
      await write('DELETE FROM ' + ma + '_availability WHERE ' + owner + '=?', [id], cx);
      for (const s of p.availability)
        await write(
          'INSERT INTO ' + ma + '_availability (' + owner + ',DayOfWeek,Slot) VALUES (?,?,?)',
          [id, s.day, s.slot],
          cx,
        );
    }
    const pairs: [string, unknown][] = [
      ['City', p.city],
      ['District', p.district],
    ];
    if (tutor)
      pairs.push(
        ['TeachingMode', p.mode],
        ['Headline', p.headline],
        ['Bio', p.bio],
        ['Education', p.education],
        ['Occupation', p.occupation],
        ['TeachingMethod', p.teachingMethod],
        ['Achievements', p.achievements],
        ['HourlyRate', p.price],
        ['ExperienceYears', p.experience],
        ['Goals', p.goals?.join('|')],
      );
    else {
      await write('INSERT IGNORE INTO student_profiles (UserID) VALUES (?)', [id], cx);
      pairs.push(
        ['PreferredMode', p.mode],
        ['BudgetMax', p.budget],
        ['Goals', p.goal],
        ['GradeID', p.gradeId],
      );
    }
    const update = pairs.filter((x) => x[1] !== undefined);
    if (update.length)
      await write(
        'UPDATE ' +
          (tutor ? 'tutors' : 'student_profiles') +
          ' SET ' +
          update.map(([key]) => key + '=?').join(',') +
          ' WHERE ' +
          owner +
          '=?',
        [...update.map((x) => x[1]), id],
        cx,
      );
    if (tutor)
      await write(
        "UPDATE tutors SET Status='pending' WHERE TutorID=? AND Status='rejected'",
        [id],
        cx,
      );
  });
  return getProfile({ ...user, name: p.name ?? user.name });
}
export async function recommendCore(
  input: Criteria,
  user: User | null,
  options?: { discoverInterests?: boolean; rankingMode?: RankingMode },
) {
  const c: Criteria = { ...input };
  const has = (x: Criteria) =>
    !!(
      x.subjectIds?.length ||
      x.gradeId ||
      x.city ||
      (x.mode && x.mode !== 'both') ||
      x.budget ||
      x.availability?.length ||
      x.goal
    );
  const currentRequest = has(input),
    uid = user?.role === 'student' ? user.id : undefined;
  const settings = uid ? await readPersonalSetting(uid) : null;
  const rankingMode: RankingMode = options?.discoverInterests
    ? 'hybrid'
    : (options?.rankingMode ?? 'hybrid');
  const useSignals = rankingMode === 'hybrid';
  const exploring = !!(uid && options?.discoverInterests && !currentRequest);
  let fromProfile = false;
  if (!currentRequest && uid && !exploring) {
    const p = await getProfile(user!);
    fromProfile = true;
    Object.assign(c, {
      subjectIds: p.subjectIds,
      gradeId: p.gradeId || undefined,
      city: p.city,
      mode: p.mode,
      budget: p.budget,
      availability: p.availability,
      goal: p.goal,
    });
  }
  // Prefer a deliberately saved exam focus over older profile defaults.
  // Also infer the exam subject from a saved goal, without overriding a requested subject.
  const forced = !currentRequest && !exploring && settings?.focus === 'ielts';
  if (forced) {
    c.goal = 'IELTS';
    delete c.gradeId;
    delete c.mode;
  }
  const targetExam = examIntent(c.goal);
  let inferredExam = false;
  if (targetExam && (forced || !currentRequest || !c.subjectIds?.length)) {
    const codes = (await getMeta()).subjects
      .filter(
        (s) =>
          /\b(tieng anh|anh van|english)\b/.test(normalize(s.name)) ||
          normalize(s.name).includes(targetExam.toLowerCase()),
      )
      .map((s) => s.id)
      .slice(0, 30);
    if (codes.length && (forced || !c.subjectIds?.some((id) => codes.includes(id)))) {
      c.subjectIds = codes;
      inferredExam = true;
    }
  }
  const anchors =
    useSignals &&
    uid &&
    settings?.historyEnabled &&
    (!currentRequest || settings.collaborativeEnabled)
      ? await loadInterestAnchors(uid)
      : [];
  const profileAnchors = currentRequest ? [] : anchors;
  const must = normalizeMust(
    c,
    inferredExam ? [...(input.must ?? ['mode']), 'subject'] : input.must,
  );
  const { tutors: everyone, truncated: poolTruncated } =
    await new TutorCandidateRepository().findPool(c, must, user?.id);
  const { eligible, failed } = splitByMust(c, everyone, must);
  let collaborativeStatus: CollaborativeStatus = 'off';
  let collaboration = new Map<number, number>();
  if (useSignals && uid && settings?.collaborativeEnabled) {
    if (!anchors.length) collaborativeStatus = 'need-anchor';
    else {
      try {
        collaboration = await collaborativeSignals(
          uid,
          anchors,
          eligible.map((t) => t.id),
        );
        collaborativeStatus = collaboration.size ? 'applied' : 'insufficient';
      } catch (e) {
        collaborativeStatus = 'unavailable';
        console.warn(
          'Collaborative ranking temporarily unavailable.',
          (e as { code?: string })?.code || 'error',
        );
      }
    }
  }
  const personal = has(c);
  let strategy = personal ? 'content' : 'popular';
  let ranks: Ranking[] | undefined;
  const remote = process.env.RECOMMENDER_URL;
  if (remote && personal && eligible.length) {
    try {
      const { must: _m, ...plain } = c;
      const response = await fetch(remote.replace(/\/$/, '') + '/rank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          criteria: plain,
          candidates: eligible.map(({ favorite: _private, ...publicFields }) => publicFields),
        }),
        signal: AbortSignal.timeout(2200),
      });
      if (!response.ok) throw new Error('ranking service');
      const shape = z
        .object({
          items: z
            .array(
              z.object({
                id: idSchema,
                score: z.number().min(0).max(100),
                reasons: z.array(z.string().max(200)).max(12),
              }),
            )
            .max(300),
        })
        .parse(await response.json());
      const valid = new Set(eligible.map((t) => t.id));
      if (
        shape.items.length !== valid.size ||
        new Set(shape.items.map((r) => r.id)).size !== valid.size ||
        shape.items.some((r) => !valid.has(r.id))
      )
        throw new Error('incomplete ranking');
      ranks = shape.items;
      strategy = 'python-content';
    } catch {
      /* fallback scores remain accessible offline */
    }
  }
  ranks ??= recommendationEngine.base(c, eligible, personal);
  const map = new Map(eligible.map((t) => [t.id, t]));
  const rankedItems = ranks.map(({ id, score, reasons }) => {
    const t = map.get(id)!,
      ex = personal ? explain(c, t) : { summary: '', matched: [], missed: [] };
    const affinity = targetExam ? examAffinity(t, targetExam) : 0;
    const guide = profileAnchors.length
      ? similarity(t, profileAnchors)
      : { points: 0, reason: null };
    const community = collaboration.get(t.id) || 0;
    const contextReasons = [
      ...(targetExam && affinity === 2
        ? ['Hồ sơ có thông tin chuyên luyện ' + targetExam + '.']
        : targetExam && affinity === 1
          ? [
              'Có môn tiếng Anh liên quan; chưa có đủ thông tin để xem là chuyên luyện ' +
                targetExam +
                '.',
            ]
          : []),
      ...(guide.reason ? [guide.reason] : []),
      ...(community
        ? ['Hồ sơ này và những gia sư bạn từng quan tâm thường được cùng quan tâm.']
        : []),
    ];
    return {
      ...t,
      score,
      reasons: [...contextReasons, ...reasons],
      summary: ex.summary,
      matched: ex.matched,
      missed: ex.missed,
      ...(contextReasons.length ? { contextReasons } : {}),
      rankContext: {
        tier: affinity,
        behavior: guide.points,
        historyWeight: historyWeight(profileAnchors.length, exploring || !personal),
        ...(community ? { collaborative: community } : {}),
        interestFirst: exploring || !has(c),
      },
    };
  });
  // Preserve the existing engine's ordering if there is no contextual signal.
  const anchorIds = new Set(anchors.map((a) => a.id));
  const shown =
    exploring && anchors.length
      ? rankedItems.filter(
          (t) =>
            !anchorIds.has(t.id) &&
            !t.favorite &&
            (t.rankContext.behavior > 0 || !!t.rankContext.collaborative),
        )
      : rankedItems;
  const items = orderRecommendation(shown);
  const mustSet = new Set<MustKey>(must);
  return {
    items,
    strategy,
    rankingMode,
    must,
    excluded: failed.size,
    pool: everyone.length,
    poolLimit: RECOMMENDATION_POOL_LIMIT,
    poolTruncated,
    relaxations: items.length ? [] : relaxations(c, everyone, must),
    usedProfile: fromProfile,
    criteria: { ...c, must },
    note: personal
      ? SCORE_NOTE
      : 'Điểm phổ biến dựa trên lượt xem và đánh giá đã điều chỉnh; không phải xác suất thành công hay kết quả học tập.',
    personalization: {
      focus: targetExam ?? null,
      historyUsed: profileAnchors.length > 0,
      explicit: currentRequest,
      exploring,
      collaborativeStatus,
    },
    priority: (['subject', 'grade', 'mode', 'city', 'budget', 'availability'] as MustKey[]).filter(
      (k) => provided(c, k) && !mustSet.has(k),
    ),
  };
}
export async function recommend(raw: unknown, user: User | null) {
  const result = await recommendCore(criteriaSchema.parse(raw), user);
  return {
    ...result,
    total: result.items.length,
    items: result.items.slice(0, 12).map(({ rankContext: _internal, ...item }) => item),
  };
}
export async function assistant(raw: unknown, user: User | null) {
  const x = z
    .object({
      message: clean(500).refine((s) => s.length >= 2),
      criteria: criteriaSchema.optional(),
    })
    .parse(raw);
  const t = normalize(x.message),
    meta = await getMeta(),
    criteria: Criteria = { ...x.criteria };
  const match = (term: string) =>
    new RegExp(
      '(?:^|[^a-z0-9])' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^a-z0-9])',
      'i',
    ).test(t);
  const subjectIds = meta.subjects.filter((s) => match(normalize(s.name))).map((s) => s.id);
  if (!subjectIds.length) {
    const aliases: Record<string, string[]> = {
      toan: ['toan hoc'],
      anh: ['tieng anh'],
      ly: ['vat ly'],
      hoa: ['hoa hoc'],
      van: ['ngu van'],
      sinh: ['sinh hoc'],
      tin: ['tin hoc'],
    };
    for (const [alias, names] of Object.entries(aliases))
      if (match(alias)) {
        const s = meta.subjects.find((q) => names.some((n) => normalize(q.name) === n));
        if (s) subjectIds.push(s.id);
      }
  }
  if (subjectIds.length) criteria.subjectIds = subjectIds;
  const grade = t.match(/\blop\s*(1[0-2]|[1-9])\b/)?.[1];
  if (grade) {
    const found = meta.grades.find((q) => normalize(q.name) === 'lop ' + grade);
    if (found) criteria.gradeId = found.id;
  }
  const city = meta.cities.find((c) => match(normalize(c)));
  if (city) criteria.city = city;
  else if (/\b(hcm|tphcm|sai gon)\b/.test(t)) criteria.city = 'TP. Hồ Chí Minh';
  if (/\b(online|truc tuyen)\b/.test(t)) criteria.mode = 'online';
  else if (/\b(offline|truc tiep|tai nha)\b/.test(t)) criteria.mode = 'offline';
  const budget = t.match(/(\d{1,4})\s*(?:k\b|nghin\b|ngan\b)/);
  const full = t.match(/(?:^|\s)(\d{2,3}(?:[., ]\d{3})+|\d{5,9})\s*(?:vnd|dong|d)?\b/);
  if (budget) criteria.budget = Number(budget[1]) * 1000;
  else if (full) criteria.budget = Math.min(100000000, Number(full[1].replace(/\D/g, '')));
  if (/\b(ielts|toeic|on thi|mat goc|nang cao|thi tot nghiep)\b/.test(t)) criteria.goal = x.message;
  const dayWords: Record<string, number> = {
    hai: 2,
    ba: 3,
    tu: 4,
    nam: 5,
    sau: 6,
    bay: 7,
    '2': 2,
    '3': 3,
    '4': 4,
    '5': 5,
    '6': 6,
    '7': 7,
  };
  const found: { day: number; slot: 'morning' | 'afternoon' | 'evening' }[] = [
    ...(criteria.availability || []),
  ];
  for (const m of t.matchAll(
    /\b(sang|chieu|toi)\s+(?:(?:thu|t)\s*(hai|ba|tu|nam|sau|bay|[2-7])|(chu nhat|cn))\b/g,
  )) {
    const slot = ({ sang: 'morning', chieu: 'afternoon', toi: 'evening' } as const)[
        m[1] as 'sang' | 'chieu' | 'toi'
      ],
      day = m[3] ? 8 : dayWords[m[2]];
    if (day && !found.some((f) => f.day === day && f.slot === slot)) found.push({ day, slot });
  }
  if (found.length) criteria.availability = found;
  const hard = new Set(criteria.must ?? []);
  if (subjectIds.length) hard.add('subject');
  if (grade && criteria.gradeId) hard.add('grade');
  if (criteria.mode && criteria.mode !== 'both') hard.add('mode');
  criteria.must = [...hard];
  const foundCriteria = Object.keys(criteria).filter((k) => k !== 'must').length > 0;
  const result = await recommend(criteria, user);
  const answer = !foundCriteria
    ? 'Bạn có thể nói môn học, lớp hoặc học phí mong muốn. Ví dụ: “Toán lớp 12 online dưới 200k”. Bên dưới là một số gia sư để bạn tham khảo.'
    : result.items.length
      ? 'Mình đã hiểu: bắt buộc ' +
        (result.must.map((k) => mustLabel[k]).join(', ') || 'chưa có tiêu chí nào') +
        '; ưu tiên ' +
        (result.priority.map((k) => mustLabel[k]).join(', ') || 'chưa có') +
        '. Mỗi gia sư có dòng lý do cụ thể bên dưới.'
      : 'Chưa có gia sư đáp ứng đủ các tiêu chí bắt buộc (' +
        result.must.map((k) => mustLabel[k]).join(', ') +
        '). ' +
        (result.relaxations[0]?.count
          ? 'Bạn có thể nới thử "' +
            result.relaxations[0].label +
            '" (được ' +
            result.relaxations[0].count +
            ' gia sư) — mình không tự đổi yêu cầu của bạn.'
          : 'Hãy thử nới từng tiêu chí.');
  return { answer, ...result, criteria: result.criteria };
}

export async function homeStats() {
  const [students, reviews, reviewItems] = await Promise.all([
    one("SELECT COUNT(*) total FROM users WHERE Role='student' AND IsActive=1"),
    one(
      "SELECT COUNT(*) total FROM reviews r JOIN tutors t ON t.TutorID=r.TutorID JOIN users u ON u.UserID=t.UserID WHERE r.IsVisible=1 AND t.Status='approved' AND u.IsActive=1",
    ),
    // Home is a curated showcase, not the full review list. Public attribution is
    // deliberately anonymous: do not select student names, IDs, or images.
    rows<{
      id: number;
      tutorId: number;
      tutorName: string;
      subjectName: string;
      rating: number;
      comment: string;
    }>(`SELECT r.ReviewID id,t.TutorID tutorId,u.FullName tutorName,
               s.SubjectName subjectName,r.Rating rating,TRIM(r.Comment) comment
        FROM reviews r
        JOIN tutor_requests req ON req.RequestID=r.RequestID AND req.StudentUserID=r.StudentUserID
             AND req.TutorID=r.TutorID AND req.Status='completed'
        JOIN subjects s ON s.SubjectID=req.SubjectID
        JOIN tutors t ON t.TutorID=r.TutorID
        JOIN users u ON u.UserID=t.UserID
        JOIN users learner ON learner.UserID=r.StudentUserID
        WHERE r.IsVisible=1 AND t.Status='approved' AND u.IsActive=1 AND learner.IsActive=1
          AND r.Rating BETWEEN 4 AND 5 AND CHAR_LENGTH(r.Comment)<=1000 AND r.Comment REGEXP '[^[:space:]]'
        ORDER BY r.ReviewID DESC LIMIT 32`),
  ]);
  // Do not amplify comments with apparent contact details on the landing page.
  // This does not edit the original review or affect its tutor-profile visibility.
  const contact = /(?:[^\s@]+@[^\s@]+\.[^\s@]+|https?:\/\/|www\.|(?:\d[ .()–-]?){8,}\d)/iu;
  return {
    students: Number(students?.total || 0),
    reviews: Number(reviews?.total || 0),
    reviewItems: reviewItems.filter((r) => !contact.test(r.comment)).slice(0, 8),
  };
}
