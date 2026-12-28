export const MIN_PEERS = 3;
const MAX_BOOST = 8;
const SHRINKAGE = 5;
export type PairEvidence = {
  anchorId: number;
  tutorId: number;
  shared: number;
  anchorUsers: number;
  tutorUsers: number;
};
export type CollaborativeStatus =
  | 'off'
  | 'need-anchor'
  | 'insufficient'
  | 'applied'
  | 'unavailable';

// Item-item cosine for binary user-item vectors with shrinkage for small support.
export function collaborativeScores(
  pairs: PairEvidence[],
  anchors: { id: number; saved: boolean }[],
) {
  const weights = new Map(anchors.map((a) => [a.id, a.saved ? 1 : 0.75]));
  const totalWeight = [...weights.values()].reduce((sum, w) => sum + w, 0);
  const scores = new Map<number, number>();
  if (!totalWeight) return scores;
  for (const p of pairs) {
    const shared = Number(p.shared),
      left = Number(p.anchorUsers),
      right = Number(p.tutorUsers),
      weight = weights.get(p.anchorId);
    if (
      !weight ||
      p.anchorId === p.tutorId ||
      weights.has(p.tutorId) ||
      ![shared, left, right].every(Number.isSafeInteger) ||
      shared < MIN_PEERS ||
      shared > Math.min(left, right)
    )
      continue;
    const cosine = shared / Math.sqrt(left * right);
    const contribution =
      (MAX_BOOST * weight * cosine * (shared / (shared + SHRINKAGE))) / totalWeight;
    scores.set(p.tutorId, Math.min(MAX_BOOST, (scores.get(p.tutorId) || 0) + contribution));
  }
  return scores;
}
