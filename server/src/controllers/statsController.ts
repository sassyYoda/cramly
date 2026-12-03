import type { Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { currentUserId } from "../middleware/auth.js";

const accuracy = (known: number, reviews: number) => (reviews === 0 ? null : Math.round((known / reviews) * 100));

export async function listQuizHistory(userId: string, take: number) {
  const entries = await prisma.quizPlayer.findMany({
    where: { userId, session: { status: "FINISHED" } },
    orderBy: { session: { endedAt: "desc" } },
    take,
    include: { session: { include: { _count: { select: { players: true } } } } },
  });
  return entries.map((entry) => ({
    id: entry.sessionId,
    code: entry.session.code,
    deckId: entry.session.deckId,
    deckTitle: entry.session.deckTitle,
    endedAt: entry.session.endedAt,
    score: entry.score,
    correctCount: entry.correctCount,
    totalCards: entry.session.totalCards,
    rank: entry.rank,
    playerCount: entry.session._count.players,
    wasHost: entry.session.hostId === userId,
  }));
}

export async function getStats(req: Request, res: Response) {
  const userId = currentUserId(req);
  const [decks, results, quizzes] = await Promise.all([
    prisma.deck.findMany({
      where: { ownerId: userId },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { cards: true } } },
    }),
    prisma.studyResult.findMany({
      where: { userId },
      select: { known: true, createdAt: true, cardId: true, card: { select: { deckId: true } } },
    }),
    listQuizHistory(userId, 5),
  ]);

  const perDeck = new Map<string, { reviews: number; known: number; lastStudiedAt: Date; cards: Set<string> }>();
  for (const result of results) {
    const entry = perDeck.get(result.card.deckId) ?? {
      reviews: 0,
      known: 0,
      lastStudiedAt: result.createdAt,
      cards: new Set<string>(),
    };
    entry.reviews += 1;
    entry.known += result.known ? 1 : 0;
    entry.cards.add(result.cardId);
    if (result.createdAt > entry.lastStudiedAt) {
      entry.lastStudiedAt = result.createdAt;
    }
    perDeck.set(result.card.deckId, entry);
  }

  const totalKnown = results.filter((result) => result.known).length;
  res.json({
    totals: {
      decks: decks.length,
      cards: decks.reduce((sum, deck) => sum + deck._count.cards, 0),
      decksStudied: perDeck.size,
      reviews: results.length,
      accuracy: accuracy(totalKnown, results.length),
      quizzesPlayed: await prisma.quizPlayer.count({ where: { userId, session: { status: "FINISHED" } } }),
    },
    decks: decks.map((deck) => {
      const entry = perDeck.get(deck.id);
      return {
        id: deck.id,
        title: deck.title,
        cardCount: deck._count.cards,
        cardsStudied: entry?.cards.size ?? 0,
        reviews: entry?.reviews ?? 0,
        accuracy: entry ? accuracy(entry.known, entry.reviews) : null,
        lastStudiedAt: entry?.lastStudiedAt ?? null,
      };
    }),
    quizzes,
  });
}
