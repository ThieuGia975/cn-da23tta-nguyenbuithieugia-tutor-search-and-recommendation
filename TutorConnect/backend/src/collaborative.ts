import { rows } from './db.js';
import type { InterestAnchor } from './personalization.js';

import { collaborativeScores, MIN_PEERS, type PairEvidence } from './collaborative-model.js';
export {
  collaborativeScores,
  MIN_PEERS,
  type PairEvidence,
  type CollaborativeStatus,
} from './collaborative-model.js';

const marks = (ids: number[]) => ids.map(() => '?').join(',');
export async function collaborativeSignals(
  uid: number,
  anchors: InterestAnchor[],
  eligible: number[],
) {
  const anchorIds = anchors.map((a) => a.id);
  const anchorSet = new Set(anchorIds);
  const candidates = [...new Set(eligible)].filter((id) => !anchorSet.has(id));
  if (!anchorIds.length || !candidates.length) return new Map<number, number>();
  const allIds = [...new Set([...anchorIds, ...candidates])];
  const pairs = await rows<PairEvidence>(
    `WITH
   audience AS (
     SELECT c.UserID,c.OptedAt,c.OptedUtcDay FROM recommendation_collaboration c
     JOIN recommendation_preferences p ON p.UserID=c.UserID AND p.UseHistory=1
     JOIN users u ON u.UserID=c.UserID AND u.Role='student' AND u.IsActive=1
     WHERE c.UserID<>? AND EXISTS (SELECT 1 FROM recommendation_collaboration own
       JOIN recommendation_preferences op ON op.UserID=own.UserID AND op.UseHistory=1 WHERE own.UserID=?)
   ),
   engaged AS (
     SELECT f.UserID,f.TutorID FROM audience a JOIN favorites f ON f.UserID=a.UserID
     WHERE f.TutorID IN (${marks(allIds)}) AND f.CreatedAt>a.OptedAt AND f.CreatedAt>=CURRENT_TIMESTAMP-INTERVAL 90 DAY
     UNION DISTINCT
     SELECT h.UserID,h.TutorID FROM audience a JOIN recommendation_history h ON h.UserID=a.UserID
     WHERE h.TutorID IN (${marks(allIds)}) AND h.ViewDay>a.OptedUtcDay AND h.ViewDay>=UTC_DATE()-INTERVAL 29 DAY
     GROUP BY h.UserID,h.TutorID HAVING COUNT(*)>=2
   ),
   supports AS (SELECT TutorID,COUNT(*) n FROM engaged GROUP BY TutorID),
   pairs AS (
     SELECT a.TutorID anchorId,b.TutorID tutorId,COUNT(*) shared FROM engaged a
     JOIN engaged b ON b.UserID=a.UserID
     WHERE a.TutorID IN (${marks(anchorIds)}) AND b.TutorID IN (${marks(candidates)})
     GROUP BY a.TutorID,b.TutorID HAVING COUNT(*)>=?
   )
   SELECT p.anchorId,p.tutorId,p.shared,x.n anchorUsers,y.n tutorUsers FROM pairs p
   JOIN supports x ON x.TutorID=p.anchorId JOIN supports y ON y.TutorID=p.tutorId`,
    [uid, uid, ...allIds, ...allIds, ...anchorIds, ...candidates, MIN_PEERS],
  );
  return collaborativeScores(pairs, anchors);
}
