import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import {
  recommendationEngine as engine,
  historyWeight,
} from '../backend/dist/recommendation-engine.js';
import { collaborativeScores, MIN_PEERS } from '../backend/dist/collaborative-model.js';
import { similarity } from '../backend/dist/interest-model.js';
import { splitByMust } from '../backend/dist/matching.js';
import { measure } from './metrics.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const output = resolve(process.argv[2] || resolve(root, 'results'));
mkdirSync(output, { recursive: true });
const seed = Number(process.argv[3] || 20261227);
assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
let state = seed >>> 0;
function random() {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return state / 4294967296;
}
const pick = (a) => a[Math.floor(random() * a.length)];
const int = (lo, hi) => lo + Math.floor(random() * (hi - lo + 1));
const subjects = ['Toán', 'Tiếng Anh', 'Vật lý', 'Hóa học', 'Ngữ văn', 'Tin học'];
const cities = ['Trà Vinh', 'Cần Thơ', 'Vĩnh Long'];
const levels = ['Lớp 8', 'Lớp 9', 'Lớp 10'];
const allTutors = Array.from({ length: 120 }, (_, i) => {
  const subject = Math.floor(i / 20) + 1;
  const id = i + 1;
  const city = pick(cities),
    style = int(0, 3),
    mode = pick(['online', 'both', 'offline']);
  const gradeIds = Array.from(new Set([int(1, 3), int(1, 3)]));
  return {
    id,
    name: 'Tutor ' + id,
    headline: subjects[subject - 1],
    bio: 'Gia sư ' + subjects[subject - 1],
    city,
    district: '',
    mode,
    price: int(8, 28) * 10000,
    rating: 3.5 + int(0, 15) / 10,
    reviews: int(0, 24),
    experience: int(1, 12),
    education: '',
    subjectIds: [subject],
    subjects: [subjects[subject - 1]],
    gradeIds,
    grades: gradeIds.map((n) => levels[n - 1]),
    approved: true,
    availability: [
      { day: int(2, 8), slot: 'evening' },
      { day: 7, slot: 'morning' },
    ],
    goals: [],
    views: 0,
    favorite: false,
    style,
  };
});
// Simulate a latent teaching-style preference absent from the search profile,
// plus explicit subject and price/grade preferences. We never use it during ranking.
function weightedSample(items, weight, n) {
  const rest = items.slice(),
    chosen = [];
  while (rest.length && chosen.length < n) {
    const w = rest.map(weight);
    let r = random() * w.reduce((a, b) => a + b, 0),
      ix = 0;
    while (ix < w.length - 1 && (r -= w[ix]) > 0) ix++;
    chosen.push(rest.splice(ix, 1)[0]);
  }
  return chosen;
}
const scenarios = [
  { name: 'style-aligned', strength: 4, learners: 240, trainMax: 5 },
  { name: 'sparse', strength: 4, learners: 72, trainMax: 2 },
  { name: 'weak-signal', strength: 0.4, learners: 240, trainMax: 5 },
];
const metadata = {
  seed,
  synthetic: true,
  split: 'training days 1–14; holdout days 15–21; novel items only',
  catalog: allTutors.length,
  scenarios,
};
const methods = ['popular', 'content', 'cf', 'hybrid-v48', 'hybrid'];
const ks = [3, 5, 10];
const records = [],
  perUser = [],
  dataset = [];
for (const scenario of scenarios) {
  const learners = Array.from({ length: scenario.learners }, (_, i) => {
    const subject = int(1, 6),
      style = int(0, 3);
    const criteria = {
      subjectIds: [subject],
      gradeId: int(1, 3),
      mode: 'online',
      city: pick(cities),
      budget: int(14, 26) * 10000,
    };
    const must = ['subject'];
    const eligible = splitByMust(criteria, allTutors, must).eligible;
    const utility = (t) => {
      const z =
        1 +
        (t.gradeIds.includes(criteria.gradeId) ? 1.2 : 0) +
        (t.price <= criteria.budget ? 1.2 : 0) +
        (t.mode === 'online' || t.mode === 'both' ? 0.8 : 0) +
        (t.city === criteria.city ? 0.6 : 0) +
        (t.style === style ? scenario.strength : 0);
      return z * z;
    };
    const cold = i % 5 === 0;
    const train = cold
      ? []
      : weightedSample(eligible, utility, int(1, scenario.trainMax)).map((t, j) => ({
          id: t.id,
          day: 1 + j,
          saved: true,
        }));
    const unseen = eligible.filter((t) => !train.some((x) => x.id === t.id));
    const test = weightedSample(unseen, utility, int(2, 4)).map((t, j) => ({
      id: t.id,
      day: 15 + j,
    }));
    return { id: i + 1, criteria, must, train, test, cold, style };
  });
  const counts = new Map();
  for (const u of learners) for (const a of u.train) counts.set(a.id, (counts.get(a.id) || 0) + 1);
  const tutors = allTutors.map((t) => ({ ...t, views: counts.get(t.id) || 0 }));
  const aggregates = new Map();
  const add = (cohort, method, k, m, ranked, eligible) => {
    const key = [cohort, method, k].join('|');
    if (!aggregates.has(key))
      aggregates.set(key, {
        cohort,
        method,
        k,
        n: 0,
        precision: 0,
        recall: 0,
        ndcg: 0,
        hitRate: 0,
        offered: new Set(),
        eligible: new Set(),
      });
    const a = aggregates.get(key);
    a.n++;
    for (const field of ['precision', 'recall', 'ndcg', 'hitRate']) a[field] += m[field];
    ranked.slice(0, k).forEach((x) => a.offered.add(x));
    eligible.forEach((x) => a.eligible.add(x));
  };
  let cfAvailable = 0;
  for (const u of learners) {
    const training = new Set(u.train.map((x) => x.id));
    const truth = u.test.map((x) => x.id);
    const candidates = splitByMust(u.criteria, tutors, u.must).eligible.filter(
      (t) => !training.has(t.id),
    );
    const ids = candidates.map((t) => t.id);
    assert.ok(truth.every((id) => ids.includes(id) && !training.has(id)));
    assert.ok(u.train.every((x) => x.day < 15) && u.test.every((x) => x.day >= 15));
    const anchors = u.train.map((a) => {
      const t = tutors[a.id - 1];
      return {
        id: a.id,
        saved: a.saved,
        subjectIds: t.subjectIds,
        gradeIds: t.gradeIds,
        mode: t.mode,
      };
    });
    const pairs = [];
    const peers = learners
      .filter((p) => p.id !== u.id)
      .map((p) => new Set(p.train.map((x) => x.id)));
    for (const a of anchors)
      for (const t of candidates) {
        let shared = 0,
          left = 0,
          right = 0;
        for (const p of peers) {
          const l = p.has(a.id),
            r = p.has(t.id);
          left += +l;
          right += +r;
          shared += +(l && r);
        }
        if (shared >= MIN_PEERS)
          pairs.push({
            anchorId: a.id,
            tutorId: t.id,
            shared,
            anchorUsers: left,
            tutorUsers: right,
          });
      }
    const collaboration = collaborativeScores(pairs, anchors);
    if (collaboration.size) cfAvailable++;
    const popular = engine.base(u.criteria, candidates, false);
    const content = engine.base(u.criteria, candidates, true);
    const byId = new Map(candidates.map((t) => [t.id, t]));

    const funcs = {
      popular: () => engine.base(u.criteria, candidates, false),
      content: () => engine.base(u.criteria, candidates, true),
      // Pure CF baseline uses popularity only as deterministic tie-break/fallback.
      cf: () =>
        popular
          .slice()
          .sort(
            (a, b) =>
              (collaboration.get(b.id) || 0) - (collaboration.get(a.id) || 0) ||
              b.score - a.score ||
              a.id - b.id,
          ),
      // Same deployed score-first formula for a profile-derived request, no feedback.
      'hybrid-v48': () =>
        engine.order(
          content.map((r) => ({
            ...r,
            rankContext: {
              tier: 0,
              behavior: similarity(byId.get(r.id), anchors).points,
              collaborative: collaboration.get(r.id) || 0,
              interestFirst: false,
            },
          })),
        ),
      hybrid: () =>
        engine.order(
          content.map((r) => ({
            ...r,
            rankContext: {
              tier: 0,
              behavior: similarity(byId.get(r.id), anchors).points,
              historyWeight: historyWeight(anchors.length, false),
              collaborative: collaboration.get(r.id) || 0,
              interestFirst: false,
            },
          })),
        ),
    };
    for (const method of methods) {
      const ranked = funcs[method]().map((x) => x.id);
      assert.deepEqual(new Set(ranked), new Set(ids));
      for (const k of ks) {
        const m = measure(ranked, truth, k);
        for (const cohort of ['all', u.cold ? 'cold' : 'warm'])
          add(cohort, method, k, m, ranked, ids);
        perUser.push({
          scenario: scenario.name,
          user: u.id,
          cohort: u.cold ? 'cold' : 'warm',
          method,
          k,
          ...m,
        });
      }
    }
  }
  for (const a of aggregates.values()) {
    const { offered, eligible, n, ...r } = a;
    records.push({
      scenario: scenario.name,
      ...r,
      n,
      precision: r.precision / n,
      recall: r.recall / n,
      ndcg: r.ndcg / n,
      hitRate: r.hitRate / n,
      coverage: offered.size / eligible.size,
      signalUsers: cfAvailable,
      scenarioUsers: learners.length,
    });
  }
  dataset.push({ scenario: scenario.name, learners });
}
const differences = [];
let bs = 87654321;
const bootRandom = () => {
  bs = (Math.imul(1664525, bs) + 1013904223) >>> 0;
  return bs / 4294967296;
};
for (const scenario of scenarios)
  for (const baseline of ['content', 'hybrid-v48']) {
    const actual = perUser.filter(
      (x) => x.scenario === scenario.name && x.method === 'hybrid' && x.k === 5,
    );
    const prior = new Map(
      perUser
        .filter((x) => x.scenario === scenario.name && x.method === baseline && x.k === 5)
        .map((x) => [x.user, x.ndcg]),
    );
    const delta = actual.map((x) => x.ndcg - prior.get(x.user));
    const mean = delta.reduce((a, b) => a + b, 0) / delta.length;
    const samples = Array.from(
      { length: 1000 },
      () =>
        Array.from(
          { length: delta.length },
          () => delta[Math.floor(bootRandom() * delta.length)],
        ).reduce((a, b) => a + b, 0) / delta.length,
    ).sort((a, b) => a - b);
    differences.push({
      scenario: scenario.name,
      baseline,
      newMethod: 'hybrid',
      n: delta.length,
      meanNdcg5Delta: mean,
      bootstrapLow: samples[24],
      bootstrapHigh: samples[974],
      resamples: 1000,
    });
  }
const csv = (rows) =>
  [Object.keys(rows[0]).join(','), ...rows.map((row) => Object.values(row).join(','))].join('\n') +
  '\n';
writeFileSync(resolve(output, 'metrics.csv'), csv(records));
writeFileSync(resolve(output, 'per-user.csv'), csv(perUser));
writeFileSync(
  resolve(output, 'dataset.json'),
  JSON.stringify({ metadata, tutors: allTutors, scenarios: dataset }, null, 2),
);
writeFileSync(
  resolve(output, 'summary.json'),
  JSON.stringify({ metadata, results: records, differences }, null, 2),
);
writeFileSync(resolve(output, 'paired-differences.csv'), csv(differences));
console.table(
  records
    .filter((r) => r.cohort === 'all' && r.k === 5)
    .map((r) => ({
      scenario: r.scenario,
      method: r.method,
      n: r.n,
      precision: r.precision.toFixed(4),
      recall: r.recall.toFixed(4),
      ndcg: r.ndcg.toFixed(4),
      coverage: r.coverage.toFixed(4),
      cfUsers: r.signalUsers,
    })),
);
