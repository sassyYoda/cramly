import { notFound } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

export async function getOwnedDeck(userId: string, deckId: string) {
  const deck = await prisma.deck.findFirst({ where: { id: deckId, ownerId: userId } });
  if (!deck) {
    throw notFound("Deck not found");
  }
  return deck;
}

export async function getOwnedCard(userId: string, cardId: string) {
  const card = await prisma.card.findFirst({ where: { id: cardId, deck: { ownerId: userId } } });
  if (!card) {
    throw notFound("Card not found");
  }
  return card;
}

export async function nextPosition(deckId: string): Promise<number> {
  const last = await prisma.card.aggregate({ where: { deckId }, _max: { position: true } });
  return (last._max.position ?? -1) + 1;
}
