import assert from 'node:assert/strict';
import test from 'node:test';
process.env.JWT_SECRET ||= 'isolated-fit-test-only-at-least-32-characters';
const { applyFitFeedback } = await import('../dist/fit-feedback.js');

test('fit feedback lowers only a privately marked eligible tutor and does not change score or introduce a candidate', () => {
  const items = [
    { id: 1, score: 91 },
    { id: 2, score: 89 },
    { id: 3, score: 72 },
  ];
  const changed = applyFitFeedback(
    items,
    new Map([
      [1, 'schedule'],
      [999999, 'other'],
    ]),
  );
  assert.deepEqual(
    changed.map((t) => [t.id, t.score]),
    [
      [2, 89],
      [1, 91],
      [3, 72],
    ],
  );
  assert.deepEqual(
    items.map((t) => t.id),
    [1, 2, 3],
  );
  assert.deepEqual(applyFitFeedback(items, new Map()), items);
});
