import type { Rng } from "../lib/random.js";

export const HISTORY_DEPTH = 5;
const UNSEEN_WEIGHT = 3;
const RECENCY = [1, 0.8, 0.6, 0.4, 0.2];

export function cardWeight(history: readonly boolean[]): number {
  if (history.length === 0) {
    return UNSEEN_WEIGHT;
  }
  let weight = 1;
  history.slice(0, HISTORY_DEPTH).forEach((known, index) => {
    if (!known) {
      weight += 2 * (RECENCY[index] ?? 0);
    }
  });
  return weight;
}

export function buildQueue<T extends { id: string }>(
  cards: readonly T[],
  historyByCard: ReadonlyMap<string, boolean[]>,
  limit: number,
  rng: Rng = Math.random,
): T[] {
  return cards
    .map((card) => {
      const weight = cardWeight(historyByCard.get(card.id) ?? []);
      const draw = Math.max(rng(), Number.EPSILON);
      return { card, key: Math.pow(draw, 1 / weight) };
    })
    .sort((a, b) => b.key - a.key)
    .slice(0, limit)
    .map((entry) => entry.card);
}
