export function measure(ranked, relevant, k) {
  const truth = new Set(relevant);
  if (!truth.size || k < 1 || new Set(ranked).size !== ranked.length)
    throw new Error('Invalid evaluation input');
  const top = ranked.slice(0, k);
  const hits = top.filter((id) => truth.has(id)).length;
  const dcg = top.reduce((sum, id, i) => sum + (truth.has(id) ? 1 / Math.log2(i + 2) : 0), 0);
  const idcg = Array.from(
    { length: Math.min(k, truth.size) },
    (_, i) => 1 / Math.log2(i + 2),
  ).reduce((a, b) => a + b, 0);
  return {
    precision: hits / k,
    recall: hits / truth.size,
    ndcg: dcg / idcg,
    hitRate: Number(hits > 0),
  };
}
