import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { createQuizSocket, type QuizSocket } from "@/lib/socket";
import type { ActionResult, RoomState } from "@/lib/types";

type RoomStatus = "connecting" | "joined" | "error";

export function useQuizRoom(code: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [myChoice, setMyChoice] = useState<number | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const socketRef = useRef<QuizSocket | null>(null);
  const indexRef = useRef(-1);

  useEffect(() => {
    const socket = createQuizSocket();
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
      setClockOffset(next.serverNow - Date.now());
      setState(next);
    };

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("room:join", { code }, (response) => {
        if (!response.ok || !response.state) {
          setStatus("error");
          setError(response.error ?? "Could not join this room");
          return;
        }
        apply(response.state);
        setMyChoice(response.you?.choice ?? null);
        setStatus("joined");
      });
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", (connectError) => {
      setConnected(false);
      if (connectError.message === "unauthorized") {
        setStatus("error");
        setError("Your session expired. Log in again to join this room.");
        socket.disconnect();
      }
    });
    socket.on("room:state", apply);

    return () => {
      socket.emit("room:leave");
      socket.disconnect();
      socketRef.current = null;
    };
  }, [code]);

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

  return { state, status, error, connected, myChoice, clockOffset, start, next, answer };
}
