import { CheckIcon, CopyIcon, TrophyIcon, WifiOffIcon, XIcon } from "lucide-react";
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Leaderboard } from "@/components/Leaderboard";
import { PageError, PageLoading } from "@/components/PageState";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/context/auth-context";
import { useCountdown } from "@/hooks/useCountdown";
import { useQuizRoom } from "@/hooks/useQuizRoom";
import { ordinal, plural } from "@/lib/format";
import type { RoomState } from "@/lib/types";
import { cn } from "@/lib/utils";

const LETTERS = ["A", "B", "C", "D"];

function Lobby({ state, isHost, meId, onStart }: { state: RoomState; isHost: boolean; meId?: string; onStart: () => void }) {
  const inviteUrl = `${window.location.origin}/quiz/${state.code}`;

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Could not copy to the clipboard");
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <div className="rounded-xl border bg-card p-6 text-center">
        <p className="text-sm text-muted-foreground">Room code</p>
        <p className="font-mono text-5xl font-semibold tracking-[0.2em]" aria-label={`Room code ${state.code.split("").join(" ")}`}>
          {state.code}
        </p>
        <p className="mt-2 text-muted-foreground">
          {state.deckTitle} · {plural(state.total, "question")} · {state.timeLimitMs / 1000}s each
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => copy(state.code, "Room code")}>
            <CopyIcon aria-hidden="true" />
            Copy code
          </Button>
          <Button variant="outline" size="sm" onClick={() => copy(inviteUrl, "Invite link")}>
            <CopyIcon aria-hidden="true" />
            Copy invite link
          </Button>
        </div>
      </div>
      <section aria-labelledby="players-heading" className="flex flex-col gap-3">
        <h2 id="players-heading" className="text-lg font-semibold" aria-live="polite">
          {plural(state.players.length, "player")} in the room
        </h2>
        <Leaderboard players={state.players} meId={meId} hostId={state.hostId} showScores={false} />
      </section>
      {isHost ? (
        <Button size="lg" onClick={onStart}>
          Start quiz
        </Button>
      ) : (
        <p role="status" className="text-center text-muted-foreground">
          Waiting for the host to start the quiz.
        </p>
      )}
    </div>
  );
}

interface QuestionProps {
  state: RoomState;
  myChoice: number | null;
  meId?: string;
  isHost: boolean;
  clockOffset: number;
  onAnswer: (choice: number) => void;
  onNext: () => void;
}

function Question({ state, myChoice, meId, isHost, clockOffset, onAnswer, onNext }: QuestionProps) {
  const remaining = useCountdown(state.endsAt, clockOffset);
  const question = state.question;
  const revealing = state.phase === "reveal";
  const reveal = state.reveal;
  const locked = myChoice !== null || revealing;
  const seconds = Math.ceil(remaining / 1000);
  const me = state.players.find((player) => player.userId === meId);
  const isLast = state.index + 1 >= state.total;

  useEffect(() => {
    if (locked || !question) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const choice = Number(event.key) - 1;
      if (target?.closest("input, textarea") || !Number.isInteger(choice) || choice < 0 || choice >= question.options.length) {
        return;
      }
      onAnswer(choice);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked, question, onAnswer]);

  if (!question) {
    return <PageLoading />;
  }

  const picks = (option: number) =>
    reveal ? Object.values(reveal.choices).filter((choice) => choice === option).length : 0;
  const wasCorrect = reveal !== null && myChoice === reveal.correctIndex;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="grid gap-2">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span className="tabular-nums">
            Question {state.index + 1} of {state.total}
          </span>
          {revealing ? (
            <span>Answer revealed</span>
          ) : (
            <span role="timer" aria-label={`${seconds} seconds left`} className={cn("font-semibold tabular-nums", seconds <= 5 && "text-destructive")}>
              {seconds}s
            </span>
          )}
        </div>
        <Progress
          value={revealing ? 0 : (remaining / state.timeLimitMs) * 100}
          aria-hidden="true"
          className="[&>*]:transition-none"
        />
      </div>

      <h1 className="text-2xl font-semibold tracking-tight text-balance break-words">{question.text}</h1>

      <ul className="grid gap-3 sm:grid-cols-2">
        {question.options.map((option, index) => {
          const isCorrect = reveal?.correctIndex === index;
          const isMine = myChoice === index;
          return (
            <li key={index}>
              <button
                type="button"
                disabled={locked}
                aria-pressed={isMine}
                onClick={() => onAnswer(index)}
                className={cn(
                  "flex h-full min-h-16 w-full items-center gap-3 rounded-xl border-2 bg-card p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  !locked && "hover:border-primary hover:bg-primary/5",
                  isMine && !revealing && "border-primary bg-primary/10",
                  revealing && isCorrect && "border-emerald-600 bg-emerald-50",
                  revealing && isMine && !isCorrect && "border-destructive bg-destructive/10",
                  locked && !isMine && !(revealing && isCorrect) && "opacity-60",
                )}
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary text-sm font-semibold"
                >
                  {LETTERS[index] ?? index + 1}
                </span>
                <span className="min-w-0 flex-1 font-medium break-words">{option}</span>
                {revealing && isCorrect && (
                  <span className="flex items-center gap-1 text-sm font-medium text-emerald-700">
                    <CheckIcon className="size-4" aria-hidden="true" />
                    Correct
                  </span>
                )}
                {revealing && isMine && !isCorrect && (
                  <span className="flex items-center gap-1 text-sm font-medium text-destructive">
                    <XIcon className="size-4" aria-hidden="true" />
                    Your pick
                  </span>
                )}
                {revealing && (
                  <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">{plural(picks(index), "pick")}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <p role="status" className="text-center text-muted-foreground">
        {revealing
          ? myChoice === null
            ? "You did not answer this one."
            : wasCorrect
              ? `Correct! You earned ${me?.lastPoints ?? 0} points.`
              : "Not quite. No points this round."
          : myChoice !== null
            ? `Answer locked in. ${state.answeredIds.length} of ${state.players.filter((player) => player.connected).length} players have answered.`
            : "Pick an answer. Faster correct answers score more. You can also press 1 to 4."}
      </p>

      {revealing && (
        <section aria-labelledby="standings-heading" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="standings-heading" className="text-lg font-semibold">
              Standings
            </h2>
            {isHost ? (
              <Button onClick={onNext}>{isLast ? "See final results" : "Next question"}</Button>
            ) : (
              <span className="text-sm text-muted-foreground tabular-nums">
                {isLast ? "Final results" : "Next question"} in {seconds}s
              </span>
            )}
          </div>
          <Leaderboard players={state.players} meId={meId} hostId={state.hostId} showGains />
        </section>
      )}
    </div>
  );
}

function Results({ state, meId }: { state: RoomState; meId?: string }) {
  const winners = state.players.filter((player) => player.rank === 1);
  const me = state.players.find((player) => player.userId === meId);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <div className="rounded-xl border bg-card p-6 text-center">
        <TrophyIcon className="mx-auto size-10 text-amber-500" aria-hidden="true" />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {winners.length > 1 ? "It is a tie!" : `${winners[0]?.name ?? "Nobody"} wins!`}
        </h1>
        {me && (
          <p className="mt-1 text-muted-foreground">
            You finished {ordinal(me.rank)} with {me.score} points and {me.correctCount} of {state.total} correct.
          </p>
        )}
      </div>
      <section aria-labelledby="final-heading" className="flex flex-col gap-3">
        <h2 id="final-heading" className="text-lg font-semibold">
          Final leaderboard
        </h2>
        <Leaderboard players={state.players} meId={meId} hostId={state.hostId} />
      </section>
      <div className="flex flex-wrap justify-center gap-2">
        <Button asChild>
          <Link to="/dashboard">Back to dashboard</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/quizzes">Quiz history</Link>
        </Button>
      </div>
    </div>
  );
}

export function QuizRoomPage() {
  const { code = "" } = useParams();
  const { user } = useAuth();
  const room = useQuizRoom(code.toUpperCase());
  const { state } = room;

  if (room.status === "error") {
    return (
      <div className="flex flex-col items-center gap-2">
        <PageError message={room.error ?? "Could not join this room"} />
        <Button variant="outline" asChild>
          <Link to="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    );
  }
  if (!state) {
    return <PageLoading label="Joining room" />;
  }

  const isHost = state.hostId === user?.id;

  return (
    <div className="flex flex-col gap-4">
      {!room.connected && (
        <p role="alert" className="mx-auto flex items-center gap-2 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900">
          <WifiOffIcon className="size-4" aria-hidden="true" />
          Connection lost. Trying to reconnect and keep your score.
        </p>
      )}
      {state.phase === "lobby" && <Lobby state={state} isHost={isHost} meId={user?.id} onStart={room.start} />}
      {(state.phase === "question" || state.phase === "reveal") && (
        <Question
          state={state}
          myChoice={room.myChoice}
          meId={user?.id}
          isHost={isHost}
          clockOffset={room.clockOffset}
          onAnswer={(choice) => room.answer(state.index, choice)}
          onNext={room.next}
        />
      )}
      {state.phase === "finished" && <Results state={state} meId={user?.id} />}
    </div>
  );
}
