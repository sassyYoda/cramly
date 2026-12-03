import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { clientOrigins } from "../config/env.js";
import { AUTH_COOKIE, verifyGuestToken, verifyToken, type GuestIdentity } from "../lib/jwt.js";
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
  "room:kick": (payload: { userId: string }, ack?: (response: ActionResult) => void) => void;
  "quiz:end": (ack?: (response: ActionResult) => void) => void;
}

interface ServerEvents {
  "room:state": (state: RoomState) => void;
  "room:kicked": () => void;
}

interface SocketData {
  userId: string;
  name: string;
  code?: string;
  guestCode?: string;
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

function authenticate(socket: QuizSocket): { userId: string } | { guest: GuestIdentity } | null {
  const token = socket.handshake.auth?.token;
  if (typeof token === "string" && token) {
    const userId = verifyToken(token, "socket");
    if (userId) {
      return { userId };
    }
    const guest = verifyGuestToken(token);
    return guest ? { guest } : null;
  }
  const cookie = readCookie(socket.handshake.headers.cookie, AUTH_COOKIE);
  const userId = cookie ? verifyToken(cookie, "session") : null;
  return userId ? { userId } : null;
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
      const identity = authenticate(socket);
      if (identity && "guest" in identity) {
        socket.data.userId = identity.guest.guestId;
        socket.data.name = identity.guest.name;
        socket.data.guestCode = identity.guest.code;
        next();
        return;
      }
      const user = identity ? await prisma.user.findUnique({ where: { id: identity.userId } }) : null;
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
      if (socket.data.guestCode && socket.data.guestCode !== code) {
        respond({ ok: false, error: "Your guest pass is for a different room" });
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

    socket.on("quiz:end", (ack) => {
      withRoom(ack, (code) => getRoom(code)!.end(socket.data.userId));
    });

    socket.on("room:kick", async (payload, ack) => {
      const code = socket.data.code;
      const room = code ? getRoom(code) : undefined;
      const targetId = String(payload?.userId ?? "");
      const result: ActionResult =
        room && code ? room.kick(socket.data.userId, targetId) : { ok: false, error: "You are not in a room" };
      if (result.ok && code) {
        const members = await io.in(code).fetchSockets();
        for (const member of members) {
          if (member.data.userId === targetId) {
            member.emit("room:kicked");
            member.leave(code);
            member.data.code = undefined;
          }
        }
        presence.delete(presenceKey(code, targetId));
      }
      if (typeof ack === "function") {
        ack(result);
      }
    });

    socket.on("room:leave", () => leaveRoom(socket));
    socket.on("disconnect", () => leaveRoom(socket));
  });

  return io;
}
