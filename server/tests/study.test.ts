import { beforeEach, describe, expect, it } from "vitest";
import { buildQueue, cardWeight } from "../src/services/studyQueue.js";
import { createDeck, resetDb, signupAgent } from "./helpers.js";

beforeEach(resetDb);

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe("study queue weighting", () => {
  it("weights missed cards above unseen cards above known cards", () => {
    const known = cardWeight([true, true, true]);
    const unseen = cardWeight([]);
    const missed = cardWeight([false, false]);
    expect(missed).toBeGreaterThan(unseen);
    expect(unseen).toBeGreaterThan(known);
    expect(cardWeight([false, true, true])).toBeGreaterThan(cardWeight([true, true, false]));
  });

  it("surfaces missed cards more often than known cards", () => {
    const cards = Array.from({ length: 10 }, (_, index) => ({ id: `c${index}` }));
    const history = new Map<string, boolean[]>();
    cards.forEach((card, index) => history.set(card.id, index < 5 ? [false, false, false] : [true, true, true]));
    const rng = seeded(42);
    let missedPicks = 0;
    const rounds = 2000;
    for (let round = 0; round < rounds; round += 1) {
      const picked = buildQueue(cards, history, 3, rng);
      missedPicks += picked.filter((card) => Number(card.id.slice(1)) < 5).length;
    }
    expect(missedPicks / (rounds * 3)).toBeGreaterThan(0.7);
  });

  it("returns every card once when the limit covers the deck", () => {
    const cards = Array.from({ length: 6 }, (_, index) => ({ id: `c${index}` }));
    const queue = buildQueue(cards, new Map(), 20, seeded(1));
    expect(queue.map((card) => card.id).sort()).toEqual(cards.map((card) => card.id));
  });
});

describe("study and stats endpoints", () => {
  it("serves a queue, records results, and reports accuracy per deck", async () => {
    const { agent } = await signupAgent();
    const { deck, cards } = await createDeck(agent);
    const empty = await createDeck(agent, [], "Untouched");

    const queue = await agent.get(`/api/decks/${deck.id}/study?limit=3`);
    expect(queue.status).toBe(200);
    expect(queue.body.cards).toHaveLength(3);
    expect(queue.body.cards[0].seen).toBe(false);

    const recorded = await agent.post("/api/study/results").send({
      results: [
        { cardId: cards[0]!.id, known: true },
        { cardId: cards[1]!.id, known: false },
        { cardId: cards[2]!.id, known: true },
        { cardId: cards[1]!.id, known: true },
      ],
    });
    expect(recorded.status).toBe(201);
    expect(recorded.body.recorded).toBe(4);

    const again = await agent.get(`/api/decks/${deck.id}/study`);
    const missed = again.body.cards.find((card: { id: string }) => card.id === cards[1]!.id);
    expect(missed).toMatchObject({ seen: true, missedRecently: true });

    const stats = await agent.get("/api/stats");
    expect(stats.body.totals).toMatchObject({ decks: 2, cards: 4, decksStudied: 1, reviews: 4, accuracy: 75 });
    const biology = stats.body.decks.find((entry: { id: string }) => entry.id === deck.id);
    expect(biology).toMatchObject({ cardCount: 4, cardsStudied: 3, reviews: 4, accuracy: 75 });
    const untouched = stats.body.decks.find((entry: { id: string }) => entry.id === empty.deck.id);
    expect(untouched).toMatchObject({ reviews: 0, accuracy: null, lastStudiedAt: null });
  });

  it("refuses results for cards the user does not own", async () => {
    const owner = await signupAgent("Owner");
    const other = await signupAgent("Other");
    const { cards } = await createDeck(owner.agent);
    const response = await other.agent.post("/api/study/results").send({ results: [{ cardId: cards[0]!.id, known: true }] });
    expect(response.status).toBe(400);
    expect((await other.agent.post("/api/study/results").send({ results: [] })).status).toBe(400);
  });
});
