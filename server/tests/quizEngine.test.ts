import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildQuizCards, QuizRoom, scoreAnswer, type QuizCard } from "../src/services/quizEngine.js";

const cards: QuizCard[] = [
  { id: "1", question: "Q1", options: ["a", "b", "c", "d"], correctIndex: 0 },
  { id: "2", question: "Q2", options: ["a", "b", "c", "d"], correctIndex: 2 },
];

function makeRoom(overrides: Partial<ConstructorParameters<typeof QuizRoom>[0]> = {}) {
  const events = { change: vi.fn(), start: vi.fn(), finish: vi.fn(), abandon: vi.fn() };
  const room = new QuizRoom({
    code: "ABC123",
    sessionId: "s1",
    deckTitle: "Deck",
    hostId: "host",
    cards,
    timeLimitMs: 10000,
    revealMs: 3000,
    emptyGraceMs: 30000,
    onChange: events.change,
    onStart: events.start,
    onFinish: events.finish,
    onAbandon: events.abandon,
    ...overrides,
  });
  return { room, events };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("quiz card building", () => {
  it("uses stored distractors and keeps the correct answer findable", () => {
    const [card] = buildQuizCards([{ id: "1", question: "Q", answer: "Right", distractors: ["W1", "W2", "W3"] }]);
    expect(card!.options).toHaveLength(4);
    expect(card!.options[card!.correctIndex]).toBe("Right");
    expect([...card!.options].sort()).toEqual(["Right", "W1", "W2", "W3"]);
  });

  it("falls back to other answers in the deck when distractors are missing", () => {
    const built = buildQuizCards([
      { id: "1", question: "Q1", answer: "A1", distractors: [] },
      { id: "2", question: "Q2", answer: "A2", distractors: ["a1", "X"] },
      { id: "3", question: "Q3", answer: "A3", distractors: [] },
      { id: "4", question: "Q4", answer: "A1", distractors: [] },
    ]);
    expect([...built[0]!.options].sort()).toEqual(["A1", "A2", "A3"]);
    expect(built[1]!.options).toHaveLength(4);
    expect(new Set(built[1]!.options.map((option) => option.toLowerCase())).size).toBe(4);
    built.forEach((card) => expect(card.options[card.correctIndex]).toBeDefined());
  });
});

describe("scoring", () => {
  it("rewards speed and never drops below the base for a correct answer", () => {
    expect(scoreAnswer(0, 10000)).toBe(1000);
    expect(scoreAnswer(5000, 10000)).toBe(750);
    expect(scoreAnswer(10000, 10000)).toBe(500);
    expect(scoreAnswer(99999, 10000)).toBe(500);
  });
});

describe("quiz room", () => {
  it("only lets the host start, and hides the answer during the question", () => {
    const { room, events } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    expect(room.start("p2")).toEqual({ ok: false, error: "Only the host can start the quiz" });
    expect(room.start("host")).toEqual({ ok: true });
    expect(room.start("host").ok).toBe(false);
    expect(events.start).toHaveBeenCalledTimes(1);

    const state = room.state();
    expect(state).toMatchObject({ phase: "question", index: 0, total: 2, reveal: null });
    expect(state.question).toEqual({ text: "Q1", options: ["a", "b", "c", "d"] });
    expect(state.endsAt).toBe(Date.now() + 10000);
    expect(JSON.stringify(state)).not.toContain("correctIndex");
  });

  it("scores by speed and correctness and reveals once everyone has answered", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.connect("p3", "Sam");
    room.start("host");

    vi.advanceTimersByTime(2000);
    expect(room.answer("host", 0, 0)).toEqual({ ok: true });
    expect(room.answer("host", 0, 1)).toEqual({ ok: false, error: "You already answered" });
    expect(room.state().answeredIds).toEqual(["host"]);
    expect(room.phase).toBe("question");

    vi.advanceTimersByTime(3000);
    room.answer("p2", 0, 0);
    expect(room.answer("p3", 0, 9).ok).toBe(false);
    room.answer("p3", 0, 3);

    const state = room.state();
    expect(state.phase).toBe("reveal");
    expect(state.reveal).toEqual({ correctIndex: 0, choices: { host: 0, p2: 0, p3: 3 } });
    expect(state.players.map((player) => [player.userId, player.score, player.rank, player.lastPoints])).toEqual([
      ["host", 900, 1, 900],
      ["p2", 750, 2, 750],
      ["p3", 0, 3, 0],
    ]);
  });

  it("closes the question when the timer runs out and rejects late answers", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.start("host");
    room.answer("p2", 0, 1);
    vi.advanceTimersByTime(10000);
    expect(room.phase).toBe("reveal");
    expect(room.answer("host", 0, 0)).toEqual({ ok: false, error: "That question is closed" });
    expect(room.state().players.every((player) => player.score === 0)).toBe(true);
  });

  it("moves through every card and finishes with a final leaderboard", () => {
    const { room, events } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.start("host");
    room.answer("host", 0, 0);
    room.answer("p2", 0, 0);
    vi.advanceTimersByTime(3000);
    expect(room.state()).toMatchObject({ phase: "question", index: 1 });
    expect(room.state().players.every((player) => player.lastPoints === 0)).toBe(true);
    expect(room.answer("host", 0, 2).ok).toBe(false);

    vi.advanceTimersByTime(1000);
    room.answer("p2", 1, 2);
    room.answer("host", 1, 1);
    expect(room.skip("p2").ok).toBe(false);
    expect(room.skip("host")).toEqual({ ok: true });

    expect(room.phase).toBe("finished");
    expect(events.finish).toHaveBeenCalledTimes(1);
    const board = room.leaderboard();
    expect(board.map((entry) => [entry.userId, entry.score, entry.correctCount, entry.rank])).toEqual([
      ["p2", 1950, 2, 1],
      ["host", 1000, 1, 2],
    ]);
    expect(room.connect("late", "Late")).toEqual({ ok: false, error: "This quiz has already ended" });
    expect(room.connect("p2", "Pat")).toEqual({ ok: true });
  });

  it("gives tied scores the same rank", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.connect("p3", "Sam");
    room.start("host");
    room.answer("host", 0, 0);
    room.answer("p2", 0, 0);
    room.answer("p3", 0, 1);
    expect(room.leaderboard().map((entry) => entry.rank)).toEqual([1, 1, 3]);
  });

  it("lets a late joiner in at the current card with zero points", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.start("host");
    room.answer("host", 0, 0);
    vi.advanceTimersByTime(4000);

    expect(room.connect("late", "Late")).toEqual({ ok: true });
    expect(room.state()).toMatchObject({ phase: "question", index: 0 });
    expect(room.phase).toBe("question");
    room.answer("p2", 0, 0);
    expect(room.phase).toBe("question");
    room.answer("late", 0, 0);
    expect(room.phase).toBe("reveal");
    const late = room.leaderboard().find((entry) => entry.userId === "late");
    expect(late).toMatchObject({ score: 800, correctCount: 1 });
  });

  it("keeps a disconnected player's score and restores them on reconnect", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.start("host");
    room.answer("p2", 0, 0);
    room.disconnect("p2");
    expect(room.phase).toBe("question");
    expect(room.state().players.find((player) => player.userId === "p2")).toMatchObject({ connected: false });

    room.answer("host", 0, 1);
    expect(room.phase).toBe("reveal");
    vi.advanceTimersByTime(3000);

    room.connect("p2", "Pat");
    const restored = room.state().players.find((player) => player.userId === "p2");
    expect(restored).toMatchObject({ connected: true, score: 1000 });
    expect(room.choiceFor("p2")).toBeNull();
    expect(room.answer("p2", 1, 2).ok).toBe(true);
  });

  it("does not wait on a disconnected player to close a question", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.start("host");
    room.answer("host", 0, 0);
    room.disconnect("p2");
    expect(room.phase).toBe("reveal");
  });

  it("hands the host role to the next connected player", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.connect("p3", "Sam");
    room.disconnect("host");
    expect(room.hostId).toBe("p2");
    expect(room.start("p2")).toEqual({ ok: true });
    room.disconnect("p2");
    expect(room.hostId).toBe("p3");
  });

  it("lets only the host end a running quiz early and keeps the scores", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    expect(room.end("host").ok).toBe(false);
    room.start("host");
    room.answer("host", 0, 0);
    expect(room.end("p2").ok).toBe(false);
    expect(room.end("host")).toEqual({ ok: true });
    expect(room.phase).toBe("finished");
    expect(room.leaderboard()[0]).toMatchObject({ userId: "host", rank: 1 });
    expect(room.leaderboard()[0]!.score).toBeGreaterThan(0);
    expect(room.end("host").ok).toBe(false);
  });

  it("gives host controls back to the room creator when they return", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.start("host");
    room.disconnect("host");
    expect(room.state().hostId).toBe("p2");
    room.connect("host", "Hana");
    expect(room.state().hostId).toBe("host");
    expect(room.state().players.find((player) => player.userId === "host")?.connected).toBe(true);
  });

  it("lets only the host remove a player, and keeps them out", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.connect("p3", "Sam");
    expect(room.kick("p2", "p3").ok).toBe(false);
    expect(room.kick("host", "host").ok).toBe(false);
    expect(room.kick("host", "nobody").ok).toBe(false);
    expect(room.kick("host", "p3")).toEqual({ ok: true });
    expect(room.state().players.map((player) => player.userId)).toEqual(["host", "p2"]);
    expect(room.connect("p3", "Sam")).toEqual({ ok: false, error: "The host removed you from this room" });
  });

  it("closes the question when the last player still thinking is removed", () => {
    const { room } = makeRoom();
    room.connect("host", "Hana");
    room.connect("p2", "Pat");
    room.connect("p3", "Sam");
    room.start("host");
    room.answer("host", 0, 0);
    room.answer("p2", 0, 1);
    room.kick("host", "p3");
    expect(room.phase).toBe("reveal");
    expect(room.leaderboard()).toHaveLength(2);
  });

  it("keeps display names distinct", () => {
    const { room } = makeRoom();
    room.connect("host", "Sam");
    room.connect("g1", "sam");
    room.connect("g2", "Sam");
    room.connect("g1", "sam");
    expect(room.state().players.map((player) => player.name)).toEqual(["Sam", "sam 2", "Sam 3"]);
  });

  it("abandons a room that stays empty past the grace period, but not one that refills", () => {
    const first = makeRoom();
    first.room.connect("host", "Hana");
    first.room.disconnect("host");
    vi.advanceTimersByTime(29000);
    first.room.connect("host", "Hana");
    vi.advanceTimersByTime(60000);
    expect(first.events.abandon).not.toHaveBeenCalled();

    first.room.disconnect("host");
    vi.advanceTimersByTime(30000);
    expect(first.events.abandon).toHaveBeenCalledTimes(1);

    const never = makeRoom();
    vi.advanceTimersByTime(30000);
    expect(never.events.abandon).toHaveBeenCalledTimes(1);
  });
});
