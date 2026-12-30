import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { measure } from './metrics.mjs';
const input = process.argv[2],
  output = process.argv[3];
assert.ok(input && output, 'Usage: node research/evaluate-labels.mjs judgments.json metrics.csv');
const data = JSON.parse(readFileSync(input, 'utf8'));
assert.ok(Array.isArray(data.queries) && data.queries.length > 0, 'No measured queries');
const summary = new Map(),
  seen = new Set(),
  methods = ['criteria', 'hybrid'];
for (const q of data.queries) {
  assert.match(q.queryId, /^Q[0-9]{1,6}$/);
  assert.ok(!seen.has(q.queryId));
  seen.add(q.queryId);
  assert.ok(
    Array.isArray(q.eligible) &&
      Array.isArray(q.relevant) &&
      q.eligible.length >= 5 &&
      q.relevant.length > 0,
  );
  const eligible = new Set(q.eligible),
    relevant = new Set(q.relevant);
  assert.ok(eligible.size === q.eligible.length && relevant.size === q.relevant.length);
  assert.ok([...eligible].every((x) => typeof x === 'string' && /^T[0-9]{1,8}$/.test(x)));
  assert.ok([...relevant].every((x) => eligible.has(x)));
  for (const method of methods) {
    const ranking = q.rankings[method];
    assert.ok(Array.isArray(ranking) && ranking.length >= 5 && ranking.length <= eligible.size);
    assert.ok(new Set(ranking).size === ranking.length && ranking.every((x) => eligible.has(x)));
    for (const k of [3, 5]) {
      const metric = measure(ranking, [...relevant], k);
      const key = method + ',' + k;
      if (!summary.has(key))
        summary.set(key, { n: 0, precision: 0, recall: 0, ndcg: 0, hitRate: 0 });
      const row = summary.get(key);
      row.n++;
      for (const m of ['precision', 'recall', 'ndcg', 'hitRate']) row[m] += metric[m];
    }
  }
}
const csv = ['method,k,n,precision,recall,ndcg,hitRate'];
for (const [key, r] of summary)
  csv.push([key, r.n, r.precision / r.n, r.recall / r.n, r.ndcg / r.n, r.hitRate / r.n].join(','));
writeFileSync(output, csv.join('\n') + '\n');
console.log('Measured queries:', seen.size);
