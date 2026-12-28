import {
  ContentStrategy,
  PopularStrategy,
  type Criteria,
  type Ranking,
  type RecommendationStrategy,
  type Tutor,
} from './domain.js';

export type RankingMode = 'hybrid' | 'criteria';
export type RankContext = {
  tier: number;
  behavior: number;
  collaborative?: number;
  interestFirst: boolean;
  historyWeight?: number;
};
export type Rankable = { id: number; score: number; rankContext?: RankContext };
export type RankExplanation = {
  base: number;
  interest: number;
  historyBonus: number;
  historyWeight: number;
  collaborativeBonus: number;
  feedbackPenalty: number;
  adjusted: number;
  interestPriority: number;
  examTier: number;
  order: 'score-first' | 'interest-first';
};
export function historyWeight(anchorCount: number, interestFirst: boolean) {
  if (anchorCount <= 0) return 0;
  return interestFirst ? 1 : Math.min(1, anchorCount / 3);
}

export class RecommendationEngine {
  constructor(
    private readonly content: RecommendationStrategy = new ContentStrategy(),
    private readonly popular: RecommendationStrategy = new PopularStrategy(),
  ) {}

  base(criteria: Criteria, tutors: Tutor[], personal: boolean): Ranking[] {
    return (personal ? this.content : this.popular).rank(criteria, tutors);
  }

  explain(item: Rankable, penalty = 0): RankExplanation {
    const interest = item.rankContext?.behavior || 0;
    const weight = item.rankContext?.historyWeight ?? 1;
    const historyBonus = Math.min(10, interest / 2) * weight;
    const collaborativeBonus = item.rankContext?.collaborative || 0;
    return {
      base: item.score,
      interest,
      historyBonus,
      historyWeight: weight,
      collaborativeBonus,
      feedbackPenalty: penalty,
      adjusted: item.score + historyBonus + collaborativeBonus - penalty,
      interestPriority: interest * weight + collaborativeBonus - penalty,
      examTier: item.rankContext?.tier || 0,
      order: item.rankContext?.interestFirst ? 'interest-first' : 'score-first',
    };
  }

  order<T extends Rankable>(items: T[], penalty: (item: T) => number = () => 0): T[] {
    return items
      .map((item, index) => ({ item, index, trace: this.explain(item, penalty(item)) }))
      .sort((a, b) => {
        const ac = a.trace,
          bc = b.trace;
        const tier = bc.examTier - ac.examTier;
        if (tier) return tier;
        const behavior = bc.interestPriority - ac.interestPriority;
        const score = bc.adjusted - ac.adjusted;
        return (
          (ac.order === 'interest-first' && bc.order === 'interest-first'
            ? behavior || score
            : score || behavior) || a.index - b.index
        );
      })
      .map((x) => x.item);
  }
}
export const recommendationEngine = new RecommendationEngine();
export function orderRecommendation<T extends Rankable>(
  items: T[],
  penalty: (item: T) => number = () => 0,
) {
  return recommendationEngine.order(items, penalty);
}
