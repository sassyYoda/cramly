import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { clientOrigins } from "../config/env.js";
import { AUTH_COOKIE, verifyToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";
import type { ActionResult, RoomState } from "../services/quizEngine.js";
import { getRoom, setBroadcaster } from "../services/roomManager.js";

interface JoinResponse {
  ok: boolean;
  error?: string;
  state?: RoomState;
  you?: { userId: string; choice: number | null };
}

interface ClientEvents {
  "room:join": (payload: { code: string }, ack?: (response: JoinResponse) => void) => void;
  "room:leave": () => void;
  "quiz:start": (ack?: (response: ActionResult) => void) => void;
  "quiz:answer": (payload: { index: number; choice: number }, ack?: (response: ActionResult) => void) => void;
  "quiz:next": (ack?: (response: ActionResult) => void) => void;
}

interface ServerEvents {
  "room:state": (state: RoomState) => void;
}

interface SocketData {
  userId: string;
  name: string;
  code?: string;
}

type QuizSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, SocketData>;

const presence = new Map<string, number>();
const presenceKey = (code: string, userId: string) => `${code}:${userId}`;

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

function authenticate(socket: QuizSocket): string | null {
  const token = socket.handshake.auth?.token;
  if (typeof token === "string" && token) {
    return verifyToken(token, "socket");
  }
  const cookie = readCookie(socket.handshake.headers.cookie, AUTH_COOKIE);
  return cookie ? verifyToken(cookie, "session") : null;
}

function leaveRoom(socket: QuizSocket) {
  const { code, userId } = socket.data;
  if (!code) {
    return;
  }
  socket.data.code = undefined;
  void socket.leave(code);
  const key = presenceKey(code, userId);
  const remaining = (presence.get(key) ?? 1) - 1;
  if (remaining > 0) {
    presence.set(key, remaining);
    return;
  }
  presence.delete(key);
  getRoom(code)?.disconnect(userId);
}

export function attachQuizSockets(httpServer: HttpServer) {
  const io = new Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>(httpServer, {
    cors: { origin: clientOrigins, credentials: true },
  });

  setBroadcaster((code, state) => {
    io.to(code).emit("room:state", state);
  });

  io.use(async (socket, next) => {
    try {
      const userId = authenticate(socket);
      const user = userId ? await prisma.user.findUnique({ where: { id: userId } }) : null;
      if (!user) {
        next(new Error("unauthorized"));
        return;
      }
      socket.data.userId = user.id;
      socket.data.name = user.name;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const withRoom = (ack: ((response: ActionResult) => void) | undefined, action: (code: string) => ActionResult) => {
      const code = socket.data.code;
      const room = code ? getRoom(code) : undefined;
      const result: ActionResult = room && code ? action(code) : { ok: false, error: "You are not in a room" };
      if (typeof ack === "function") {
        ack(result);
      }
    };

    socket.on("room:join", async (payload, ack) => {
      const respond = (response: JoinResponse) => {
        if (typeof ack === "function") {
          ack(response);
        }
      };
      const code = typeof payload?.code === "string" ? payload.code.trim().toUpperCase() : "";
      const room = getRoom(code);
      if (!room) {
        respond({ ok: false, error: "No active room with that code" });
        return;
      }
      if (socket.data.code && socket.data.code !== code) {
        leaveRoom(socket);
      }
      const alreadyJoined = socket.data.code === code;
      await socket.join(code);
      const result = room.connect(socket.data.userId, socket.data.name);
      if (!result.ok) {
        await socket.leave(code);
        respond(result);
        return;
      }
      if (!alreadyJoined) {
        socket.data.code = code;
        const key = presenceKey(code, socket.data.userId);
        presence.set(key, (presence.get(key) ?? 0) + 1);
      }
      respond({
        ok: true,
        state: room.state(),
        you: { userId: socket.data.userId, choice: room.choiceFor(socket.data.userId) },
      });
    });

    socket.on("quiz:start", (ack) => {
      withRoom(ack, (code) => getRoom(code)!.start(socket.data.userId));
    });

    socket.on("quiz:answer", (payload, ack) => {
      withRoom(ack, (code) => getRoom(code)!.answer(socket.data.userId, Number(payload?.index), Number(payload?.choice)));
    });

    socket.on("quiz:next", (ack) => {
      withRoom(ack, (code) => getRoom(code)!.skip(socket.data.userId));
    });

    socket.on("room:leave", () => leaveRoom(socket));
    socket.on("disconnect", () => leaveRoom(socket));
  });

  return io;
}
