import { z } from 'zod';
import { criteriaSchema, recommendCore } from './catalog.js';
import { provided, vnd } from './matching.js';
import type { User } from './domain.js';
const input = z.object({
  criteria: criteriaSchema,
  budgetA: z.number().int().min(10000).max(100000000),
  budgetB: z.number().int().min(10000).max(100000000),
  rankingMode: z.enum(['hybrid', 'criteria']).optional(),
});
// Chạy cùng một yêu cầu với hai mức ngân sách và giải thích vì sao danh sách thay đổi.
export async function compareBudgets(raw: unknown, user: User | null) {
  const p = input.parse(raw);
  const run = async (budget: number) => {
    const must = p.criteria.must ?? undefined;
    const r = await recommendCore({ ...p.criteria, budget, must }, user, {
      rankingMode: p.rankingMode,
    });
    return {
      budget,
      must: r.must,
      items: r.items.slice(0, 12).map((t) => ({
        id: t.id,
        name: t.name,
        price: t.price,
        score: t.score,
        summary: t.summary,
        missed: t.missed,
      })),
      total: r.items.length,
      excluded: r.excluded,
    };
  };
  const [a, b] = await Promise.all([run(p.budgetA), run(p.budgetB)]);
  const budgetIsHard = a.must.includes('budget');
  const posA = new Map(a.items.map((t, i) => [t.id, i + 1])),
    posB = new Map(b.items.map((t, i) => [t.id, i + 1]));
  const scoreA = new Map(a.items.map((t) => [t.id, t.score])),
    scoreB = new Map(b.items.map((t) => [t.id, t.score]));
  const nameOf = new Map([...a.items, ...b.items].map((t) => [t.id, t]));
  const added = b.items
    .filter((t) => !posA.has(t.id))
    .map((t) => ({
      id: t.id,
      name: t.name,
      why: budgetIsHard
        ? 'Học phí ' +
          vnd(t.price) +
          '/buổi nằm trong mức ' +
          vnd(p.budgetB) +
          ' nhưng vượt ' +
          vnd(p.budgetA) +
          '.'
        : 'Vào top 12 do điểm tiêu chí học phí thay đổi.',
    }));
  const removed = a.items
    .filter((t) => !posB.has(t.id))
    .map((t) => ({
      id: t.id,
      name: t.name,
      why: budgetIsHard
        ? 'Học phí ' + vnd(t.price) + '/buổi vượt mức ' + vnd(p.budgetB) + '.'
        : 'Rời top 12 vì các gia sư khác phù hợp hơn ở mức ' + vnd(p.budgetB) + '.',
    }));
  const moved = [...posA]
    .filter(([id, from]) => posB.has(id) && posB.get(id) !== from)
    .map(([id, from]) => {
      const t = nameOf.get(id)!,
        to = posB.get(id)!;
      return {
        id,
        name: t.name,
        from,
        to,
        why:
          'Điểm ' +
          scoreA.get(id) +
          ' → ' +
          scoreB.get(id) +
          ' (' +
          (t.price <= Math.min(p.budgetA, p.budgetB)
            ? 'trong cả hai ngân sách; thứ hạng đổi vì gia sư khác vào/ra'
            : t.price <= p.budgetB
              ? 'học phí ' + vnd(t.price) + ' trong ' + vnd(p.budgetB)
              : 'học phí ' + vnd(t.price) + ' vượt ' + vnd(p.budgetB)) +
          ').',
      };
    });
  const hasBudget = provided({ ...p.criteria, budget: p.budgetA }, 'budget');
  return {
    a,
    b,
    added,
    removed,
    moved,
    budgetIsHard: hasBudget && budgetIsHard,
    explanation: budgetIsHard
      ? 'Học phí đang là tiêu chí bắt buộc nên đổi ngân sách sẽ thêm hoặc loại gia sư theo mức giá.'
      : 'Học phí đang là tiêu chí ưu tiên nên đổi ngân sách chủ yếu làm đổi thứ hạng; không gia sư nào bị loại vì giá.',
  };
}
