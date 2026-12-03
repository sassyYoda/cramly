import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import type { RoomState } from "../src/services/quizEngine.js";
import { clearRooms, flushRoomWrites } from "../src/services/roomManager.js";
import { attachQuizSockets } from "../src/sockets/quiz.js";
import request from "supertest";
import { app, createDeck, resetDb, sampleCards, signupAgent } from "./helpers.js";

let httpServer: HttpServer;
let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  httpServer = createServer(app);
  attachQuizSockets(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterAll(async () => {
  sockets.forEach((socket) => socket.disconnect());
  clearRooms();
  await new Promise((resolve) => httpServer.close(resolve));
});

beforeEach(async () => {
  clearRooms();
  await resetDb();
});

async function openSocket(source: Awaited<ReturnType<typeof signupAgent>>["agent"] | string) {
  const token = typeof source === "string" ? source : (await source.get("/api/auth/socket-token")).body.token;
  const socket = connect(url, { auth: { token }, transports: ["websocket"], forceNew: true });
  sockets.push(socket);
  const states: RoomState[] = [];
  socket.on("room:state", (state: RoomState) => states.push(state));
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
  });
  const waitFor = async (predicate: (state: RoomState) => boolean) => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const match = [...states].reverse().find(predicate);
      if (match) {
        return match;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("Timed out waiting for room state");
  };
  return { socket, states, waitFor };
}

const answerFor = (text: string) => sampleCards.find((card) => card.question === text)!.answer;

describe("live quiz rooms", () => {
  it("rejects sockets without a valid token", async () => {
    const socket = connect(url, { auth: { token: "bogus" }, transports: ["websocket"], forceNew: true });
    sockets.push(socket);
    const error = await new Promise<Error>((resolve) => socket.once("connect_error", resolve));
    expect(error.message).toBe("unauthorized");
  });

  it("requires at least two cards and reports unknown rooms", async () => {
    const host = await signupAgent("Host");
    const { deck } = await createDeck(host.agent, [sampleCards[0]!]);
    expect((await host.agent.post("/api/quiz/rooms").send({ deckId: deck.id })).status).toBe(400);
    expect((await host.agent.get("/api/quiz/rooms/ZZZZZZ")).status).toBe(404);

    const client = await openSocket(host.agent);
    const joined = await client.socket.emitWithAck("room:join", { code: "ZZZZZZ" });
    expect(joined).toEqual({ ok: false, error: "No active room with that code" });
    expect(await client.socket.emitWithAck("quiz:start")).toEqual({ ok: false, error: "You are not in a room" });
  });

  it("plays a full round between two players and saves the results", async () => {
    const host = await signupAgent("Host");
    const guest = await signupAgent("Guest");
    const { deck } = await createDeck(host.agent, sampleCards.slice(0, 3));

    const created = await host.agent.post("/api/quiz/rooms").send({ deckId: deck.id, timeLimitSeconds: 10 });
    expect(created.status).toBe(201);
    const code: string = created.body.code;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(created.body.totalCards).toBe(3);

    const preview = await guest.agent.get(`/api/quiz/rooms/${code.toLowerCase()}`);
    expect(preview.body).toMatchObject({ code, deckTitle: "Biology", phase: "lobby", totalCards: 3 });

    const a = await openSocket(host.agent);
    const b = await openSocket(guest.agent);
    const joinedA = await a.socket.emitWithAck("room:join", { code });
    expect(joinedA.ok).toBe(true);
    expect(joinedA.you).toEqual({ userId: host.user.id, choice: null });
    const joinedB = await b.socket.emitWithAck("room:join", { code: code.toLowerCase() });
    expect(joinedB.state.players.map((player: { name: string }) => player.name)).toEqual(["Host", "Guest"]);
    await a.waitFor((state) => state.players.length === 2);

    expect((await b.socket.emitWithAck("quiz:start")).ok).toBe(false);
    expect(await a.socket.emitWithAck("quiz:start")).toEqual({ ok: true });

    for (let index = 0; index < 3; index += 1) {
      const question = await a.waitFor((state) => state.phase === "question" && state.index === index);
      const seenByGuest = await b.waitFor((state) => state.phase === "question" && state.index === index);
      expect(seenByGuest.question).toEqual(question.question);
      expect(question.reveal).toBeNull();

      const correct = question.question!.options.indexOf(answerFor(question.question!.text));
      expect(correct).toBeGreaterThanOrEqual(0);
      const wrong = (correct + 1) % question.question!.options.length;
      expect((await a.socket.emitWithAck("quiz:answer", { index, choice: correct })).ok).toBe(true);
      expect((await b.socket.emitWithAck("quiz:answer", { index, choice: wrong })).ok).toBe(true);

      const reveal = await b.waitFor((state) => state.phase === "reveal" && state.index === index);
      expect(reveal.reveal!.correctIndex).toBe(correct);
      expect(reveal.reveal!.choices).toEqual({ [host.user.id]: correct, [guest.user.id]: wrong });
      expect((await a.socket.emitWithAck("quiz:next")).ok).toBe(true);
    }

    const finished = await b.waitFor((state) => state.phase === "finished");
    expect(finished.players.map((player) => [player.name, player.rank, player.correctCount])).toEqual([
      ["Host", 1, 3],
      ["Guest", 2, 0],
    ]);
    expect(finished.players[0]!.score).toBeGreaterThan(1500);

    await flushRoomWrites();
    const session = await prisma.quizSession.findFirstOrThrow({ where: { code }, include: { players: true } });
    expect(session.status).toBe("FINISHED");
    expect(session.startedAt).not.toBeNull();
    expect(session.players).toHaveLength(2);

    const history = await guest.agent.get("/api/quiz/history");
    expect(history.body.quizzes).toHaveLength(1);
    expect(history.body.quizzes[0]).toMatchObject({
      deckTitle: "Biology",
      rank: 2,
      playerCount: 2,
      correctCount: 0,
      totalCards: 3,
      wasHost: false,
    });
    const stats = await host.agent.get("/api/stats");
    expect(stats.body.totals.quizzesPlayed).toBe(1);
    expect(stats.body.quizzes[0]).toMatchObject({ rank: 1, wasHost: true });
  });

  it("marks a player offline on disconnect and restores them with their answer on rejoin", async () => {
    const host = await signupAgent("Host");
    const guest = await signupAgent("Guest");
    const { deck } = await createDeck(host.agent, sampleCards.slice(0, 2));
    const { body } = await host.agent.post("/api/quiz/rooms").send({ deckId: deck.id, timeLimitSeconds: 30 });

    const a = await openSocket(host.agent);
    const b = await openSocket(guest.agent);
    await a.socket.emitWithAck("room:join", { code: body.code });
    await b.socket.emitWithAck("room:join", { code: body.code });
    await a.socket.emitWithAck("quiz:start");
    await b.waitFor((state) => state.phase === "question");
    await b.socket.emitWithAck("quiz:answer", { index: 0, choice: 1 });

    b.socket.disconnect();
    const offline = await a.waitFor((state) => state.players.some((player) => !player.connected));
    expect(offline.phase).toBe("question");

    const again = await openSocket(guest.agent);
    const rejoined = await again.socket.emitWithAck("room:join", { code: body.code });
    expect(rejoined.ok).toBe(true);
    expect(rejoined.you.choice).toBe(1);
    expect(rejoined.state.players.every((player: { connected: boolean }) => player.connected)).toBe(true);
    expect(rejoined.state.phase).toBe("question");
  });

  it("lets guests join with only a name, play, and appear in the saved results", async () => {
    const host = await signupAgent("Host");
    const { deck } = await createDeck(host.agent, sampleCards.slice(0, 2));
    const { body } = await host.agent.post("/api/quiz/rooms").send({ deckId: deck.id, timeLimitSeconds: 10 });
    const code: string = body.code;

    expect((await request(app).get(`/api/quiz/rooms/${code}`)).status).toBe(200);
    expect((await request(app).post("/api/quiz/rooms").send({ deckId: deck.id })).status).toBe(401);
    expect((await request(app).post("/api/quiz/rooms/ZZZZZZ/guest").send({ name: "Zed" })).status).toBe(404);
    expect((await request(app).post(`/api/quiz/rooms/${code}/guest`).send({ name: "   " })).status).toBe(400);
    expect((await request(app).post(`/api/quiz/rooms/${code}/guest`).send({ name: "x".repeat(21) })).status).toBe(400);

    const pass = await request(app).post(`/api/quiz/rooms/${code}/guest`).send({ name: "  Gia   Guest " });
    expect(pass.status).toBe(201);
    expect(pass.body.guest.name).toBe("Gia Guest");
    expect(pass.body.guest.id).toMatch(/^guest_/);
    expect((await request(app).get("/api/decks").set("Cookie", `cramly_token=${pass.body.token}`)).status).toBe(401);

    const a = await openSocket(host.agent);
    const g = await openSocket(pass.body.token);
    await a.socket.emitWithAck("room:join", { code });
    const joined = await g.socket.emitWithAck("room:join", { code });
    expect(joined.ok).toBe(true);
    expect(joined.you.userId).toBe(pass.body.guest.id);
    expect((await g.socket.emitWithAck("quiz:start")).ok).toBe(false);

    const other = await host.agent.post("/api/quiz/rooms").send({ deckId: deck.id });
    expect((await g.socket.emitWithAck("room:join", { code: other.body.code })).ok).toBe(false);

    await a.socket.emitWithAck("quiz:start");
    for (let index = 0; index < 2; index += 1) {
      const question = await g.waitFor((state) => state.phase === "question" && state.index === index);
      const correct = question.question!.options.indexOf(answerFor(question.question!.text));
      await g.socket.emitWithAck("quiz:answer", { index, choice: correct });
      await a.socket.emitWithAck("quiz:answer", { index, choice: (correct + 1) % question.question!.options.length });
      await a.waitFor((state) => state.phase === "reveal" && state.index === index);
      await a.socket.emitWithAck("quiz:next");
    }
    const finished = await a.waitFor((state) => state.phase === "finished");
    expect(finished.players.map((player) => [player.name, player.rank])).toEqual([
      ["Gia Guest", 1],
      ["Host", 2],
    ]);

    await flushRoomWrites();
    const session = await prisma.quizSession.findFirstOrThrow({ where: { code }, include: { players: true } });
    expect(session.status).toBe("FINISHED");
    expect(session.players.map((player) => [player.name, player.userId === null]).sort()).toEqual([
      ["Gia Guest", true],
      ["Host", false],
    ]);
    const history = await host.agent.get("/api/quiz/history");
    expect(history.body.quizzes[0]).toMatchObject({ rank: 2, playerCount: 2 });
  });

  it("lets the host remove a player from the room", async () => {
    const host = await signupAgent("Host");
    const { deck } = await createDeck(host.agent, sampleCards.slice(0, 2));
    const { body } = await host.agent.post("/api/quiz/rooms").send({ deckId: deck.id });
    const pass = await request(app).post(`/api/quiz/rooms/${body.code}/guest`).send({ name: "Rowdy" });

    const a = await openSocket(host.agent);
    const g = await openSocket(pass.body.token);
    await a.socket.emitWithAck("room:join", { code: body.code });
    await g.socket.emitWithAck("room:join", { code: body.code });
    const kicked = new Promise<void>((resolve) => g.socket.once("room:kicked", () => resolve()));

    expect((await g.socket.emitWithAck("room:kick", { userId: host.user.id })).ok).toBe(false);
    expect(await a.socket.emitWithAck("room:kick", { userId: pass.body.guest.id })).toEqual({ ok: true });
    await kicked;
    const after = await a.waitFor((state) => state.players.length === 1);
    expect(after.players[0]!.name).toBe("Host");
    expect(await g.socket.emitWithAck("room:join", { code: body.code })).toEqual({
      ok: false,
      error: "The host removed you from this room",
    });
  });
});
