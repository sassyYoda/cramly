import type { Request, Response } from "express";
import { badRequest } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { currentUserId } from "../middleware/auth.js";
import { getOwnedDeck } from "../services/deckAccess.js";
import { buildQueue, HISTORY_DEPTH } from "../services/studyQueue.js";

export async function getStudyQueue(req: Request, res: Response) {
  const userId = currentUserId(req);
  const deck = await getOwnedDeck(userId, String(req.params.deckId ?? ""));
  const requested = Number(req.query.limit);
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 100) : 20;

  const [cards, results] = await Promise.all([
    prisma.card.findMany({ where: { deckId: deck.id }, orderBy: { position: "asc" } }),
    prisma.studyResult.findMany({
      where: { userId, card: { deckId: deck.id } },
      orderBy: { createdAt: "desc" },
      select: { cardId: true, known: true },
    }),
  ]);

  const history = new Map<string, boolean[]>();
  for (const result of results) {
    const entries = history.get(result.cardId) ?? [];
    if (entries.length < HISTORY_DEPTH) {
      entries.push(result.known);
      history.set(result.cardId, entries);
    }
  }

  const queue = buildQueue(cards, history, limit);
  res.json({
    deck: { id: deck.id, title: deck.title, cardCount: cards.length },
    cards: queue.map((card) => ({
      id: card.id,
      question: card.question,
      answer: card.answer,
      seen: history.has(card.id),
      missedRecently: (history.get(card.id) ?? []).some((known) => !known),
    })),
  });
}

export async function recordResults(req: Request, res: Response) {
  const userId = currentUserId(req);
  const { results } = req.body as { results: { cardId: string; known: boolean }[] };
  const cardIds = [...new Set(results.map((result) => result.cardId))];
  const owned = await prisma.card.count({ where: { id: { in: cardIds }, deck: { ownerId: userId } } });
  if (owned !== cardIds.length) {
    throw badRequest("Some of those cards are not in your decks");
  }
  const created = await prisma.studyResult.createMany({
    data: results.map((result) => ({ userId, cardId: result.cardId, known: result.known })),
  });
  res.status(201).json({ recorded: created.count });
}
