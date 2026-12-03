import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { clearActiveRoom, saveActiveRoom } from "@/lib/activeRoom";
import { clearGuestPass } from "@/lib/guest";
import { createQuizSocket, type QuizSocket } from "@/lib/socket";
import type { ActionResult, RoomState } from "@/lib/types";

type RoomStatus = "connecting" | "joined" | "error";

export function useQuizRoom(code: string, guestToken: string | null) {
  const [state, setState] = useState<RoomState | null>(null);
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [myChoice, setMyChoice] = useState<number | null>(null);
  const [meId, setMeId] = useState<string | undefined>(undefined);
  const [clockOffset, setClockOffset] = useState(0);
  const socketRef = useRef<QuizSocket | null>(null);
  const indexRef = useRef(-1);

  useEffect(() => {
    const socket = createQuizSocket(guestToken);
    socketRef.current = socket;
    indexRef.current = -1;
    setState(null);
    setStatus("connecting");
    setError(null);

    const apply = (next: RoomState) => {
      if (next.index !== indexRef.current) {
        indexRef.current = next.index;
        setMyChoice(null);
      }
      if (next.phase === "finished") {
        clearActiveRoom(code);
      } else {
        saveActiveRoom(code);
      }
      setClockOffset(next.serverNow - Date.now());
      setState(next);
    };

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("room:join", { code }, (response) => {
        if (!response.ok || !response.state) {
          clearActiveRoom(code);
          setStatus("error");
          setError(response.error ?? "Could not join this room");
          return;
        }
        apply(response.state);
        setMyChoice(response.you?.choice ?? null);
        setMeId(response.you?.userId);
        setStatus("joined");
      });
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", (connectError) => {
      setConnected(false);
      if (connectError.message === "unauthorized") {
        setStatus("error");
        if (guestToken) {
          clearGuestPass(code);
        }
        setError(
          guestToken
            ? "Your guest pass expired. Reload the page to join again."
            : "Your session expired. Log in again to join this room.",
        );
        socket.disconnect();
      }
    });
    socket.on("room:kicked", () => {
      clearGuestPass(code);
      clearActiveRoom(code);
      setStatus("error");
      setError("The host removed you from this room.");
      socket.disconnect();
    });
    socket.on("room:state", apply);

    return () => {
      socket.emit("room:leave");
      socket.disconnect();
      socketRef.current = null;
    };
  }, [code, guestToken]);

  const report = useCallback((result: ActionResult) => {
    if (!result.ok) {
      toast.error(result.error);
    }
  }, []);

  const start = useCallback(() => {
    socketRef.current?.emit("quiz:start", report);
  }, [report]);

  const next = useCallback(() => {
    socketRef.current?.emit("quiz:next", report);
  }, [report]);

  const end = useCallback(() => {
    socketRef.current?.emit("quiz:end", report);
  }, [report]);

  const kick = useCallback(
    (userId: string) => {
      socketRef.current?.emit("room:kick", { userId }, report);
    },
    [report],
  );

  const answer = useCallback((index: number, choice: number) => {
    setMyChoice(choice);
    socketRef.current?.emit("quiz:answer", { index, choice }, (result) => {
      if (!result.ok) {
        toast.error(result.error);
        if (result.error !== "You already answered") {
          setMyChoice(null);
        }
      }
    });
  }, []);

  return { state, status, error, connected, myChoice, meId, clockOffset, start, next, end, answer, kick };
}
