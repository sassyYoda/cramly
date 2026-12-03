import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { badRequest, notFound } from "../lib/errors.js";
import { GUEST_PREFIX, signGuestToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";
import { shuffle } from "../lib/random.js";
import { currentUserId } from "../middleware/auth.js";
import { getOwnedDeck } from "../services/deckAccess.js";
import { ensureDeckDistractors } from "../services/flashcardAi.js";
import { buildQuizCards } from "../services/quizEngine.js";
import { createRoom, getRoom } from "../services/roomManager.js";
import { listQuizHistory } from "./statsController.js";

const DISTRACTOR_WAIT_MS = 25000;

function withTimeout(work: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void work.finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export async function createQuizRoom(req: Request, res: Response) {
  const userId = currentUserId(req);
  const body = req.body as { deckId: string; timeLimitSeconds: number; cardCount?: number };
  const deck = await getOwnedDeck(userId, body.deckId);
  const cardTotal = await prisma.card.count({ where: { deckId: deck.id } });
  if (cardTotal < 2) {
    throw badRequest("A deck needs at least 2 cards to host a quiz");
  }

  await withTimeout(ensureDeckDistractors(deck.id), DISTRACTOR_WAIT_MS);

  const cards = await prisma.card.findMany({ where: { deckId: deck.id }, orderBy: { position: "asc" } });
  const quizCards = shuffle(buildQuizCards(cards)).slice(0, body.cardCount ?? 20);
  const room = await createRoom({
    hostId: userId,
    deckId: deck.id,
    deckTitle: deck.title,
    cards: quizCards,
    timeLimitMs: body.timeLimitSeconds * 1000,
  });
  res.status(201).json({ code: room.code, totalCards: quizCards.length });
}

export function getQuizRoom(req: Request, res: Response) {
  const room = getRoom(String(req.params.code ?? ""));
  if (!room) {
    throw notFound("No active room with that code");
  }
  const state = room.state();
  res.json({
    code: state.code,
    deckTitle: state.deckTitle,
    phase: state.phase,
    playerCount: state.players.length,
    totalCards: state.total,
  });
}

export function joinAsGuest(req: Request, res: Response) {
  const room = getRoom(String(req.params.code ?? ""));
  if (!room) {
    throw notFound("No active room with that code");
  }
  if (room.phase === "finished") {
    throw badRequest("This quiz has already ended");
  }
  const { name } = req.body as { name: string };
  const guest = { guestId: `${GUEST_PREFIX}${randomBytes(9).toString("base64url")}`, name, code: room.code };
  res.status(201).json({ token: signGuestToken(guest), guest: { id: guest.guestId, name } });
}

export async function getQuizHistory(req: Request, res: Response) {
  res.json({ quizzes: await listQuizHistory(currentUserId(req), 50) });
}
