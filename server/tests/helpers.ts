import request from "supertest";
import type { Mock } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

export const app = createApp();

export const anthropicParse = (globalThis as unknown as { __anthropicParse: Mock }).__anthropicParse;

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "QuizPlayer", "QuizSession", "StudyResult", "Card", "Deck", "User" RESTART IDENTITY CASCADE',
  );
  anthropicParse.mockReset();
  anthropicParse.mockRejectedValue(new Error("AI disabled in tests"));
}

export async function signupAgent(name = "Ada") {
  const agent = request.agent(app);
  const email = `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const response = await agent.post("/api/auth/signup").send({ name, email, password: "password123" });
  return { agent, user: response.body.user as { id: string; name: string; email: string }, email };
}

export const sampleCards = [
  { question: "What organelle produces ATP?", answer: "Mitochondria" },
  { question: "What molecule carries genetic information?", answer: "DNA" },
  { question: "What process do plants use to make glucose?", answer: "Photosynthesis" },
  { question: "What is the basic unit of life?", answer: "The cell" },
];

export async function createDeck(agent: ReturnType<typeof request.agent>, cards = sampleCards, title = "Biology") {
  const response = await agent.post("/api/decks").send({ title, cards });
  return response.body as {
    deck: { id: string; shareId: string; title: string; cardCount: number };
    cards: { id: string; question: string; answer: string }[];
  };
}
