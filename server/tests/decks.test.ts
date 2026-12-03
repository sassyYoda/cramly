import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, createDeck, resetDb, sampleCards, signupAgent } from "./helpers.js";

beforeEach(resetDb);

describe("decks and cards", () => {
  it("creates, lists, renames, and deletes a deck", async () => {
    const { agent } = await signupAgent();
    const created = await agent.post("/api/decks").send({ title: "  Chem  " });
    expect(created.status).toBe(201);
    expect(created.body.deck).toMatchObject({ title: "Chem", isPublic: false, cardCount: 0 });
    const id = created.body.deck.id;

    const list = await agent.get("/api/decks");
    expect(list.body.decks).toHaveLength(1);

    const renamed = await agent.patch(`/api/decks/${id}`).send({ title: "Organic Chem", isPublic: true });
    expect(renamed.body.deck).toMatchObject({ title: "Organic Chem", isPublic: true });

    expect((await agent.delete(`/api/decks/${id}`)).status).toBe(204);
    expect((await agent.get(`/api/decks/${id}`)).status).toBe(404);
  });

  it("validates deck and card input", async () => {
    const { agent } = await signupAgent();
    expect((await agent.post("/api/decks").send({ title: "" })).status).toBe(400);
    expect((await agent.post("/api/decks").send({})).status).toBe(400);
    const { deck } = await createDeck(agent);
    expect((await agent.patch(`/api/decks/${deck.id}`).send({})).status).toBe(400);
    expect((await agent.post(`/api/decks/${deck.id}/cards`).send({ question: "Q?" })).status).toBe(400);
    expect((await agent.post(`/api/decks/${deck.id}/cards/bulk`).send({ cards: [] })).status).toBe(400);
  });

  it("adds, edits, and removes cards in order", async () => {
    const { agent } = await signupAgent();
    const { deck, cards } = await createDeck(agent);
    expect(cards.map((card) => card.question)).toEqual(sampleCards.map((card) => card.question));

    const added = await agent.post(`/api/decks/${deck.id}/cards`).send({ question: "New?", answer: "Yes" });
    expect(added.status).toBe(201);
    const bulk = await agent
      .post(`/api/decks/${deck.id}/cards/bulk`)
      .send({ cards: [{ question: "B1?", answer: "1" }, { question: "B2?", answer: "2" }] });
    expect(bulk.body.cards).toHaveLength(2);

    const edited = await agent.patch(`/api/cards/${added.body.card.id}`).send({ answer: "No" });
    expect(edited.body.card).toMatchObject({ question: "New?", answer: "No" });

    expect((await agent.delete(`/api/cards/${cards[0]!.id}`)).status).toBe(204);
    const fetched = await agent.get(`/api/decks/${deck.id}`);
    expect(fetched.body.deck.cardCount).toBe(6);
    expect(fetched.body.cards.map((card: { question: string }) => card.question)).toEqual([
      sampleCards[1]!.question,
      sampleCards[2]!.question,
      sampleCards[3]!.question,
      "New?",
      "B1?",
      "B2?",
    ]);
  });

  it("hides other users' decks and cards", async () => {
    const owner = await signupAgent("Owner");
    const other = await signupAgent("Other");
    const { deck, cards } = await createDeck(owner.agent);
    const cardId = cards[0]!.id;

    expect((await other.agent.get(`/api/decks/${deck.id}`)).status).toBe(404);
    expect((await other.agent.patch(`/api/decks/${deck.id}`).send({ title: "Mine" })).status).toBe(404);
    expect((await other.agent.delete(`/api/decks/${deck.id}`)).status).toBe(404);
    expect((await other.agent.post(`/api/decks/${deck.id}/cards`).send({ question: "Q", answer: "A" })).status).toBe(404);
    expect((await other.agent.patch(`/api/cards/${cardId}`).send({ answer: "Hacked" })).status).toBe(404);
    expect((await other.agent.delete(`/api/cards/${cardId}`)).status).toBe(404);
    expect((await other.agent.get(`/api/decks/${deck.id}/study`)).status).toBe(404);
    expect((await other.agent.post("/api/quiz/rooms").send({ deckId: deck.id })).status).toBe(404);
    expect((await other.agent.get("/api/decks")).body.decks).toHaveLength(0);
  });

  it("shares a deck by link only while it is public, and lets others copy it", async () => {
    const owner = await signupAgent("Owner");
    const other = await signupAgent("Other");
    const { deck } = await createDeck(owner.agent);

    expect((await request(app).get(`/api/shared/${deck.shareId}`)).status).toBe(404);
    await owner.agent.patch(`/api/decks/${deck.id}`).send({ isPublic: true });

    const shared = await request(app).get(`/api/shared/${deck.shareId}`);
    expect(shared.status).toBe(200);
    expect(shared.body.deck).toMatchObject({ title: "Biology", ownerName: "Owner", cardCount: 4 });
    expect(shared.body.cards).toHaveLength(4);

    expect((await request(app).post(`/api/shared/${deck.shareId}/copy`)).status).toBe(401);
    const copy = await other.agent.post(`/api/shared/${deck.shareId}/copy`);
    expect(copy.status).toBe(201);
    expect(copy.body.deck.id).not.toBe(deck.id);
    const copied = await other.agent.get(`/api/decks/${copy.body.deck.id}`);
    expect(copied.body.cards).toHaveLength(4);
    expect(copied.body.deck.isPublic).toBe(false);

    await owner.agent.patch(`/api/decks/${deck.id}`).send({ isPublic: false });
    expect((await request(app).get(`/api/shared/${deck.shareId}`)).status).toBe(404);
  });
});
