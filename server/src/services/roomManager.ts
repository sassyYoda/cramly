import { isTest } from "../config/env.js";
import { GUEST_PREFIX } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";
import { createRoomCode } from "../lib/random.js";
import { QuizRoom, type QuizCard, type RoomState } from "./quizEngine.js";

type Broadcaster = (code: string, state: RoomState) => void;

interface CreateRoomInput {
  hostId: string;
  deckId: string;
  deckTitle: string;
  cards: QuizCard[];
  timeLimitMs: number;
  revealMs?: number;
}

const FINISHED_RETENTION_MS = 10 * 60 * 1000;

const rooms = new Map<string, QuizRoom>();
const pendingWrites = new Set<Promise<unknown>>();
let broadcaster: Broadcaster = () => {};

function track(work: Promise<unknown>): void {
  const guarded = work
    .catch((error: unknown) => {
      if (!isTest) {
        console.error("Quiz persistence failed:", error);
      }
    })
    .finally(() => pendingWrites.delete(guarded));
  pendingWrites.add(guarded);
}

async function persistResults(room: QuizRoom): Promise<void> {
  const leaderboard = room.leaderboard();
  await prisma.$transaction([
    prisma.quizSession.update({
      where: { id: room.sessionId },
      data: { status: "FINISHED", endedAt: new Date() },
    }),
    prisma.quizPlayer.createMany({
      data: leaderboard.map((entry) => ({
        sessionId: room.sessionId,
        userId: entry.userId.startsWith(GUEST_PREFIX) ? null : entry.userId,
        name: entry.name,
        score: entry.score,
        correctCount: entry.correctCount,
        rank: entry.rank,
      })),
    }),
  ]);
}

export function setBroadcaster(next: Broadcaster): void {
  broadcaster = next;
}

export function getRoom(code: string): QuizRoom | undefined {
  return rooms.get(code.trim().toUpperCase());
}

export async function createRoom(input: CreateRoomInput): Promise<QuizRoom> {
  let code = createRoomCode();
  while (rooms.has(code)) {
    code = createRoomCode();
  }
  const session = await prisma.quizSession.create({
    data: {
      code,
      deckId: input.deckId,
      deckTitle: input.deckTitle,
      hostId: input.hostId,
      totalCards: input.cards.length,
    },
  });
  const room = new QuizRoom({
    code,
    sessionId: session.id,
    deckTitle: input.deckTitle,
    hostId: input.hostId,
    cards: input.cards,
    timeLimitMs: input.timeLimitMs,
    revealMs: input.revealMs,
    onChange: (current) => broadcaster(current.code, current.state()),
    onStart: (current) =>
      track(
        prisma.quizSession.update({
          where: { id: current.sessionId },
          data: { status: "ACTIVE", startedAt: new Date() },
        }),
      ),
    onFinish: (current) => {
      track(persistResults(current));
      const timer = setTimeout(() => {
        current.destroy();
        rooms.delete(current.code);
      }, FINISHED_RETENTION_MS);
      timer.unref();
    },
    onAbandon: (current) => {
      rooms.delete(current.code);
      track(
        prisma.quizSession.update({
          where: { id: current.sessionId },
          data: { status: "ABANDONED", endedAt: new Date() },
        }),
      );
    },
  });
  rooms.set(code, room);
  return room;
}

export async function flushRoomWrites(): Promise<void> {
  await Promise.all([...pendingWrites]);
}

export function clearRooms(): void {
  rooms.forEach((room) => room.destroy());
  rooms.clear();
}
