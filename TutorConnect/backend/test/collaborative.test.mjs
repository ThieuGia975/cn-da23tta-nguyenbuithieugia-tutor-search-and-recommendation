import test from 'node:test';
import assert from 'node:assert/strict';
import { collaborativeScores } from '../dist/collaborative.js';
process.env.JWT_SECRET ||= 'local-collaborative-test-only-not-for-deployment';
const { orderRecommendation } = await import('../dist/personalization.js');

const anchor = { id: 1, saved: true };
const evidence = (tutorId, shared, anchorUsers, tutorUsers) => ({
  anchorId: 1,
  tutorId,
  shared,
  anchorUsers,
  tutorUsers,
});
test('binary cosine rejects small or impossible support and does not resuggest anchors', () => {
  const scores = collaborativeScores(
    [evidence(2, 2, 4, 5), evidence(3, 3, 3, 3), evidence(4, 8, 3, 6), evidence(1, 3, 3, 3)],
    [anchor],
  );
  assert.deepEqual([...scores], [[3, 3]]);
});
test('cosine normalizes popular items and shrinkage penalizes small groups', () => {
  const scores = collaborativeScores(
    [evidence(2, 3, 4, 4), evidence(3, 3, 4, 40), evidence(4, 4, 4, 4)],
    [anchor],
  );
  assert.ok(scores.get(4) > scores.get(2));
  assert.ok(scores.get(2) > scores.get(3));
  assert.ok([...scores.values()].every((x) => x > 0 && x <= 8));
});
test('observed-on-several-days anchors carry less weight relative to saved anchors', () => {
  const savedAndViewed = new Map(
    collaborativeScores(
      [evidence(3, 3, 3, 3), { ...evidence(4, 3, 3, 3), anchorId: 2 }],
      [anchor, { id: 2, saved: false }],
    ),
  );
  assert.ok(savedAndViewed.get(3) > savedAndViewed.get(4));
});
test('bounded boost breaks close ordering but retains exam tier and feedback penalty', () => {
  const item = (id, score, tier, collaborative = 0) => ({
    id,
    score,
    rankContext: { tier, behavior: 0, interestFirst: false, collaborative },
  });
  const rows = [item(1, 91, 1), item(2, 89, 1, 3), item(3, 80, 2), item(4, 70, 1, 8)];
  assert.deepEqual(
    orderRecommendation(rows).map((x) => x.id),
    [3, 2, 1, 4],
  );
  assert.deepEqual(
    orderRecommendation(rows, (x) => (x.id === 2 ? 4 : 0)).map((x) => x.id),
    [3, 1, 2, 4],
  );
});
