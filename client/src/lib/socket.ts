import { io, type Socket } from "socket.io-client";
import { api } from "@/lib/api";
import type { ActionResult, JoinResponse, RoomState } from "@/lib/types";

interface ServerEvents {
  "room:state": (state: RoomState) => void;
  "room:kicked": () => void;
}

interface ClientEvents {
  "room:join": (payload: { code: string }, ack: (response: JoinResponse) => void) => void;
  "room:leave": () => void;
  "quiz:start": (ack: (response: ActionResult) => void) => void;
  "quiz:answer": (payload: { index: number; choice: number }, ack: (response: ActionResult) => void) => void;
  "quiz:next": (ack: (response: ActionResult) => void) => void;
  "quiz:end": (ack: (response: ActionResult) => void) => void;
  "room:kick": (payload: { userId: string }, ack: (response: ActionResult) => void) => void;
}

export type QuizSocket = Socket<ServerEvents, ClientEvents>;

export function createQuizSocket(guestToken: string | null): QuizSocket {
  const url = import.meta.env.VITE_SOCKET_URL || undefined;
  const options = {
    withCredentials: true,
    auth: (callback: (data: { token?: string }) => void) => {
      if (guestToken) {
        callback({ token: guestToken });
        return;
      }
      api
        .get<{ token: string }>("/auth/socket-token")
        .then(({ token }) => callback({ token }))
        .catch(() => callback({}));
    },
  };
  return url ? io(url, options) : io(options);
}
