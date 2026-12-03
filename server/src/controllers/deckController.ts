import type { Request, Response } from "express";
import type { Card, Deck } from "@prisma/client";
import { notFound } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { createShareId } from "../lib/random.js";
import { currentUserId } from "../middleware/auth.js";
import { getOwnedCard, getOwnedDeck, nextPosition } from "../services/deckAccess.js";
import { ensureDeckDistractors } from "../services/flashcardAi.js";

interface CardInput {
  question: string;
  answer: string;
}

const deckView = (deck: Deck, cardCount: number) => ({
  id: deck.id,
  title: deck.title,
  description: deck.description,
  isPublic: deck.isPublic,
  shareId: deck.shareId,
  cardCount,
  createdAt: deck.createdAt,
  updatedAt: deck.updatedAt,
});

const cardView = (card: Card) => ({
  id: card.id,
  question: card.question,
  answer: card.answer,
  position: card.position,
});

const param = (req: Request, name: string) => String(req.params[name] ?? "");

function fillDistractorsInBackground(deckId: string) {
  void ensureDeckDistractors(deckId).catch(() => undefined);
}

export async function listDecks(req: Request, res: Response) {
  const decks = await prisma.deck.findMany({
    where: { ownerId: currentUserId(req) },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { cards: true } } },
  });
  res.json({ decks: decks.map((deck) => deckView(deck, deck._count.cards)) });
}

export async function createDeck(req: Request, res: Response) {
  const body = req.body as { title: string; description: string; isPublic: boolean; cards: CardInput[] };
  const deck = await prisma.deck.create({
    data: {
      ownerId: currentUserId(req),
      title: body.title,
      description: body.description,
      isPublic: body.isPublic,
      shareId: createShareId(),
      cards: {
        create: body.cards.map((card, position) => ({ ...card, position })),
      },
    },
    include: { cards: { orderBy: { position: "asc" } } },
  });
  if (deck.cards.length > 0) {
    fillDistractorsInBackground(deck.id);
  }
  res.status(201).json({ deck: deckView(deck, deck.cards.length), cards: deck.cards.map(cardView) });
}

export async function getDeck(req: Request, res: Response) {
  const deck = await getOwnedDeck(currentUserId(req), param(req, "deckId"));
  const cards = await prisma.card.findMany({ where: { deckId: deck.id }, orderBy: { position: "asc" } });
  res.json({ deck: deckView(deck, cards.length), cards: cards.map(cardView) });
}

export async function updateDeck(req: Request, res: Response) {
  const deck = await getOwnedDeck(currentUserId(req), param(req, "deckId"));
  const updated = await prisma.deck.update({
    where: { id: deck.id },
    data: req.body,
    include: { _count: { select: { cards: true } } },
  });
  res.json({ deck: deckView(updated, updated._count.cards) });
}

export async function deleteDeck(req: Request, res: Response) {
  const deck = await getOwnedDeck(currentUserId(req), param(req, "deckId"));
  await prisma.deck.delete({ where: { id: deck.id } });
  res.status(204).end();
}

export async function addCard(req: Request, res: Response) {
  const deck = await getOwnedDeck(currentUserId(req), param(req, "deckId"));
  const body = req.body as CardInput;
  const card = await prisma.card.create({
    data: { deckId: deck.id, question: body.question, answer: body.answer, position: await nextPosition(deck.id) },
  });
  await prisma.deck.update({ where: { id: deck.id }, data: { updatedAt: new Date() } });
  res.status(201).json({ card: cardView(card) });
}

export async function addCards(req: Request, res: Response) {
  const deck = await getOwnedDeck(currentUserId(req), param(req, "deckId"));
  const { cards } = req.body as { cards: CardInput[] };
  const start = await nextPosition(deck.id);
  const created = await prisma.card.createManyAndReturn({
    data: cards.map((card, index) => ({ deckId: deck.id, ...card, position: start + index })),
  });
  await prisma.deck.update({ where: { id: deck.id }, data: { updatedAt: new Date() } });
  fillDistractorsInBackground(deck.id);
  res.status(201).json({ cards: created.sort((a, b) => a.position - b.position).map(cardView) });
}

export async function updateCard(req: Request, res: Response) {
  const card = await getOwnedCard(currentUserId(req), param(req, "cardId"));
  const body = req.body as Partial<CardInput>;
  const updated = await prisma.card.update({
    where: { id: card.id },
    data: { ...body, distractors: [] },
  });
  res.json({ card: cardView(updated) });
}

export async function deleteCard(req: Request, res: Response) {
  const card = await getOwnedCard(currentUserId(req), param(req, "cardId"));
  await prisma.card.delete({ where: { id: card.id } });
  res.status(204).end();
}

async function findSharedDeck(shareId: string) {
  const deck = await prisma.deck.findFirst({
    where: { shareId, isPublic: true },
    include: { owner: { select: { name: true } }, cards: { orderBy: { position: "asc" } } },
  });
  if (!deck) {
    throw notFound("This deck is private or no longer exists");
  }
  return deck;
}

export async function getSharedDeck(req: Request, res: Response) {
  const deck = await findSharedDeck(param(req, "shareId"));
  res.json({
    deck: {
      title: deck.title,
      description: deck.description,
      ownerName: deck.owner.name,
      cardCount: deck.cards.length,
      shareId: deck.shareId,
    },
    cards: deck.cards.map(cardView),
  });
}

export async function copySharedDeck(req: Request, res: Response) {
  const source = await findSharedDeck(param(req, "shareId"));
  const copy = await prisma.deck.create({
    data: {
      ownerId: currentUserId(req),
      title: source.title,
      description: source.description,
      shareId: createShareId(),
      cards: {
        create: source.cards.map((card) => ({
          question: card.question,
          answer: card.answer,
          distractors: card.distractors,
          position: card.position,
        })),
      },
    },
  });
  res.status(201).json({ deck: deckView(copy, source.cards.length) });
}
