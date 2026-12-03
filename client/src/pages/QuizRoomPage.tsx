import { CheckIcon, CopyIcon, Loader2Icon, TrophyIcon, WifiOffIcon, XIcon } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Leaderboard } from "@/components/Leaderboard";
import { PageError, PageLoading } from "@/components/PageState";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/context/auth-context";
import { useCountdown } from "@/hooks/useCountdown";
import { useQuizRoom } from "@/hooks/useQuizRoom";
import { api, errorMessage } from "@/lib/api";
import { ordinal, plural } from "@/lib/format";
import { loadGuestPass, saveGuestPass, type GuestPass } from "@/lib/guest";
import type { RoomState } from "@/lib/types";
import { cn } from "@/lib/utils";

const LETTERS = ["A", "B", "C", "D"];

interface LobbyProps {
  state: RoomState;
  isHost: boolean;
  meId?: string;
  onStart: () => void;
  onKick: (userId: string) => void;
}

function Lobby({ state, isHost, meId, onStart, onKick }: LobbyProps) {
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
      <div className="flex flex-col items-center rounded-xl border bg-card p-6 text-center">
        <p className="text-sm text-muted-foreground">
          Join at <span className="font-medium text-foreground">{window.location.host}</span> with room code
        </p>
        <p className="font-mono text-5xl font-semibold tracking-[0.2em]" aria-label={`Room code ${state.code.split("").join(" ")}`}>
          {state.code}
        </p>
        <p className="mt-2 text-muted-foreground">
          {state.deckTitle} · {plural(state.total, "question")} · {state.timeLimitMs / 1000}s each
        </p>
        <div className="mt-4 rounded-lg bg-white p-3">
          <QRCodeSVG value={inviteUrl} size={176} title={`QR code to join room ${state.code}`} />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">Scan to join. No account needed.</p>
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
        <Leaderboard
          players={state.players}
          meId={meId}
          hostId={state.hostId}
          showScores={false}
          onKick={isHost ? onKick : undefined}
        />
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
  onEnd: () => void;
}

function Question({ state, myChoice, meId, isHost, clockOffset, onAnswer, onNext, onEnd }: QuestionProps) {
  const [confirmingEnd, setConfirmingEnd] = useState(false);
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

      {isHost && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-t pt-4">
          {confirmingEnd ? (
            <>
              <span className="text-sm text-muted-foreground">End the quiz for everyone and show final results?</span>
              <Button variant="destructive" size="sm" onClick={onEnd}>
                End quiz now
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmingEnd(false)}>
                Keep playing
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setConfirmingEnd(true)}>
              End quiz early
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function Results({ state, meId, isGuest }: { state: RoomState; meId?: string; isGuest: boolean }) {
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
      {isGuest ? (
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-muted-foreground">Want to make your own decks and host a room?</p>
          <Button asChild>
            <Link to="/signup">Create a free account</Link>
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link to="/dashboard">Back to dashboard</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/quizzes">Quiz history</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function GuestJoin({ code, onJoined }: { code: string; onJoined: (pass: GuestPass) => void }) {
  const location = useLocation();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Enter a name so others can see you on the leaderboard");
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const response = await api.post<{ token: string; guest: { id: string; name: string } }>(
        `/quiz/rooms/${code}/guest`,
        { name },
        true,
      );
      const pass = { token: response.token, id: response.guest.id, name: response.guest.name };
      saveGuestPass(code, pass);
      onJoined(pass);
    } catch (joinError) {
      setError(errorMessage(joinError));
      setJoining(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-4 py-8">
      <div className="text-center">
        <p className="text-sm text-muted-foreground">Joining room</p>
        <h1 className="font-mono text-4xl font-semibold tracking-[0.2em]">{code}</h1>
      </div>
      <form onSubmit={handleSubmit} className="grid gap-4 rounded-xl border bg-card p-4">
        <FormField id="guest-name" label="Your name" error={error ?? undefined}>
          <Input
            id="guest-name"
            value={name}
            maxLength={20}
            autoComplete="nickname"
            autoFocus
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "guest-name-error" : undefined}
          />
        </FormField>
        <Button type="submit" size="lg" disabled={joining}>
          {joining && <Loader2Icon className="animate-spin" aria-hidden="true" />}
          Join game
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        Have an account?{" "}
        <Link
          to="/login"
          state={{ from: location.pathname }}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Log in to play as yourself
        </Link>
      </p>
    </div>
  );
}

function Room({ code, guestToken }: { code: string; guestToken: string | null }) {
  const room = useQuizRoom(code, guestToken);
  const { state, meId } = room;

  if (room.status === "error") {
    return (
      <div className="flex flex-col items-center gap-2">
        <PageError message={room.error ?? "Could not join this room"} />
        <Button variant="outline" asChild>
          <Link to="/">Back to home</Link>
        </Button>
      </div>
    );
  }
  if (!state) {
    return <PageLoading label="Joining room" />;
  }

  const isHost = state.hostId === meId;

  return (
    <div className="flex flex-col gap-4">
      {!room.connected && (
        <p role="alert" className="mx-auto flex items-center gap-2 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900">
          <WifiOffIcon className="size-4" aria-hidden="true" />
          Connection lost. Trying to reconnect and keep your score.
        </p>
      )}
      {state.phase === "lobby" && (
        <Lobby state={state} isHost={isHost} meId={meId} onStart={room.start} onKick={room.kick} />
      )}
      {(state.phase === "question" || state.phase === "reveal") && (
        <Question
          state={state}
          myChoice={room.myChoice}
          meId={meId}
          isHost={isHost}
          clockOffset={room.clockOffset}
          onAnswer={(choice) => room.answer(state.index, choice)}
          onNext={room.next}
          onEnd={room.end}
        />
      )}
      {state.phase === "finished" && <Results state={state} meId={meId} isGuest={guestToken !== null} />}
    </div>
  );
}

export function QuizRoomPage() {
  const params = useParams();
  const code = (params.code ?? "").toUpperCase();
  const { user, loading } = useAuth();
  const [guest, setGuest] = useState<GuestPass | null>(() => loadGuestPass(code));

  if (loading) {
    return <PageLoading />;
  }
  if (user) {
    return <Room key={`user-${code}`} code={code} guestToken={null} />;
  }
  if (guest) {
    return <Room key={`guest-${code}`} code={code} guestToken={guest.token} />;
  }
  return <GuestJoin code={code} onJoined={setGuest} />;
}
