import test from 'node:test';
import assert from 'node:assert/strict';
import { RecommendationEngine, historyWeight } from '../dist/recommendation-engine.js';
import { measure } from '../../research/metrics.mjs';

test('engine delegates to injected strategies without mutating candidates', () => {
  const candidates = [{ id: 42 }];
  const base = new RecommendationEngine(
    { rank: (criteria, tutors) => [{ id: tutors[0].id, score: criteria.budget, reasons: [] }] },
    { rank: () => [{ id: 42, score: 7, reasons: [] }] },
  );
  assert.equal(base.base({ budget: 91 }, candidates, true)[0].score, 91);
  assert.equal(base.base({}, candidates, false)[0].score, 7);
  assert.deepEqual(candidates, [{ id: 42 }]);
});
test('explanation mirrors score-first and interest-first ordering, not raw base score', () => {
  const engine = new RecommendationEngine();
  const a = {
    id: 1,
    score: 80,
    rankContext: { tier: 0, behavior: 10, collaborative: 3, interestFirst: false },
  };
  const b = { id: 2, score: 90, rankContext: { tier: 0, behavior: 0, interestFirst: false } };
  assert.deepEqual(engine.explain(a, 2), {
    base: 80,
    interest: 10,
    historyBonus: 5,
    historyWeight: 1,
    collaborativeBonus: 3,
    feedbackPenalty: 2,
    adjusted: 86,
    interestPriority: 11,
    examTier: 0,
    order: 'score-first',
  });
  assert.deepEqual(
    engine.order([a, b]).map((x) => x.id),
    [2, 1],
  );
  const interest = [a, b].map((x) => ({
    ...x,
    rankContext: { ...x.rankContext, interestFirst: true },
  }));
  assert.deepEqual(
    engine.order(interest).map((x) => x.id),
    [1, 2],
  );
  assert.deepEqual(
    engine.order(interest, (x) => (x.id === 1 ? 15 : 0)).map((x) => x.id),
    [2, 1],
  );
});
test('ranking metrics: known values, zero hits, reject duplicate rankings', () => {
  const m = measure([3, 2, 1, 4], [1, 3], 3);
  assert.equal(m.precision, 2 / 3);
  assert.equal(m.recall, 1);
  assert.ok(Math.abs(m.ndcg - 1.5 / (1 + 1 / Math.log2(3))) < 1e-12);
  assert.equal(measure([4, 5, 6], [1], 3).ndcg, 0);
  assert.throws(() => measure([1, 1], [1], 2));
});

test('one anchor is weak evidence in a profile request but full strength for deliberate discovery', () => {
  assert.equal(historyWeight(0, false), 0);
  assert.equal(historyWeight(1, false), 1 / 3);
  assert.equal(historyWeight(2, false), 2 / 3);
  assert.equal(historyWeight(3, false), 1);
  assert.equal(historyWeight(1, true), 1);
  const engine = new RecommendationEngine();
  const item = {
    id: 1,
    score: 80,
    rankContext: {
      tier: 0,
      behavior: 20,
      historyWeight: historyWeight(1, false),
      collaborative: 3,
      interestFirst: false,
    },
  };
  assert.ok(Math.abs(engine.explain(item).adjusted - (80 + 10 / 3 + 3)) < 1e-10);
});
