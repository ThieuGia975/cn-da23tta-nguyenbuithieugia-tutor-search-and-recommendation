import { one, write } from './db.js';
import type { Tutor } from './domain.js';

/** SQL generated only by server code; interpolate trusted table expressions, never request strings. */
export function displayedPriceSql(subjectIds: number[] = [], all = false) {
  const ids = subjectIds.map((n) => {
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error('Invalid pricing subject');
    return n;
  });
  const effective = 'COALESCE(f.HourlyRate,t.HourlyRate)';
  const scope = ids.length ? ' AND f.SubjectID IN (' + ids.join(',') + ')' : '';
  const aggregate =
    all && ids.length
      ? 'CASE WHEN MIN(' + effective + ')<=0 THEN 0 ELSE MAX(' + effective + ') END'
      : 'MIN(NULLIF(' + effective + ',0))';
  const fallback = ids.length ? '0' : 't.HourlyRate';
  return (
    'COALESCE((SELECT ' +
    aggregate +
    ' FROM tutor_subjects f WHERE f.TutorID=t.TutorID' +
    scope +
    '),' +
    fallback +
    ')'
  );
}
export function tutorPrice<T extends Tutor>(t: T, subjectIds: number[] = [], all = false): T {
  const rates = t.subjectRates ?? [];
  const matched = rates.filter((r) => subjectIds.includes(r.subjectId));
  const pool = matched.length ? matched : rates;
  if (!pool.length) return { ...t, price: Number(t.price), priceScope: 'default' };
  const values = pool.map((x) => x.rate);
  const positives = values.filter((x) => x > 0);
  const price =
    all && matched.length
      ? values.includes(0)
        ? 0
        : Math.max(...values)
      : positives.length
        ? Math.min(...positives)
        : 0;
  return {
    ...t,
    price,
    priceScope:
      matched.length === 1
        ? 'subject'
        : matched.length > 1 && all
          ? 'matched-max'
          : new Set(values).size > 1
            ? 'minimum'
            : 'default',
  };
}

export async function ensureSubjectPricing() {
  const exists = async (table: string, column: string) =>
    !!(await one(
      'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?',
      [table, column],
    ));
  if (!(await exists('tutor_subjects', 'HourlyRate')))
    await write('ALTER TABLE tutor_subjects ADD HourlyRate INT UNSIGNED NULL DEFAULT NULL');
  if (!(await exists('tutor_requests', 'QuotedRate')))
    await write('ALTER TABLE tutor_requests ADD QuotedRate INT UNSIGNED NULL DEFAULT NULL');
  // Legacy ordinary requests lacked a snapshot. Favor an already opened payment,
  // then the existing tutor default. A plan item always has its own saved price.
  await write(`UPDATE tutor_requests r JOIN tutors t ON t.TutorID=r.TutorID
 LEFT JOIN lesson_plan_items lp ON lp.RequestID=r.RequestID
 SET r.QuotedRate=COALESCE(lp.Price,
  (SELECT p.AmountVnd FROM booking_payments p WHERE p.RequestID=r.RequestID ORDER BY (p.Status='paid') DESC,p.PaymentID DESC LIMIT 1),
  t.HourlyRate) WHERE r.QuotedRate IS NULL`);
}
