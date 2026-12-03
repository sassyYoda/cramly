import { ArrowLeftIcon, CheckIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { PageError, PageLoading } from "@/components/PageState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useAsync } from "@/hooks/useAsync";
import { api, errorMessage } from "@/lib/api";
import { plural } from "@/lib/format";
import type { StudyCard } from "@/lib/types";

interface QueuePayload {
  deck: { id: string; title: string; cardCount: number };
  cards: StudyCard[];
}

const MAX_REPEATS = 2;

export function StudyPage() {
  const { deckId = "" } = useParams();
  const { data, error, loading, reload } = useAsync(
    () => api.get<QueuePayload>(`/decks/${deckId}/study?limit=20`),
    [deckId],
  );
  const [queue, setQueue] = useState<StudyCard[]>([]);
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState<Set<string>>(new Set());
  const [missed, setMissed] = useState<Map<string, number>>(new Map());

  useEffect(() => {
    if (data) {
      setQueue(data.cards);
      setPosition(0);
      setFlipped(false);
      setKnown(new Set());
      setMissed(new Map());
    }
  }, [data]);

  const current = queue[position];
  const finished = queue.length > 0 && position >= queue.length;

  const mark = useCallback(
    (wasKnown: boolean) => {
      if (!current) {
        return;
      }
      api.post("/study/results", { results: [{ cardId: current.id, known: wasKnown }] }).catch((saveError: unknown) => {
        toast.error(`Could not save that result. ${errorMessage(saveError)}`);
      });
      if (wasKnown) {
        setKnown((previous) => new Set(previous).add(current.id));
      } else {
        const misses = (missed.get(current.id) ?? 0) + 1;
        setMissed((previous) => new Map(previous).set(current.id, misses));
        setKnown((previous) => {
          const next = new Set(previous);
          next.delete(current.id);
          return next;
        });
        if (misses <= MAX_REPEATS) {
          setQueue((previous) => [...previous, current]);
        }
      }
      setFlipped(false);
      setPosition((value) => value + 1);
    },
    [current, missed],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (!current || event.metaKey || event.ctrlKey || event.altKey || target?.closest("button, a, input, textarea")) {
        return;
      }
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        setFlipped((value) => !value);
      } else if (flipped && (event.key === "ArrowRight" || event.key.toLowerCase() === "k")) {
        mark(true);
      } else if (flipped && (event.key === "ArrowLeft" || event.key.toLowerCase() === "m")) {
        mark(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, flipped, mark]);

  if (loading && !data) {
    return <PageLoading label="Building your study session" />;
  }
  if (error || !data) {
    return <PageError message={error ?? "Could not start a study session"} onRetry={reload} />;
  }

  const backLink = (
    <Link
      to={`/decks/${data.deck.id}`}
      className="flex w-fit items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeftIcon className="size-4" aria-hidden="true" />
      {data.deck.title}
    </Link>
  );

  if (data.cards.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <p className="text-muted-foreground">This deck has no cards to study yet.</p>
      </div>
    );
  }

  if (finished) {
    const missedCards = data.cards.filter((card) => missed.has(card.id));
    const firstTry = data.cards.length - missedCards.length;
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        {backLink}
        <div className="rounded-xl border bg-card p-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight" tabIndex={-1}>
            Session complete
          </h1>
          <p className="mt-2 text-muted-foreground">
            You knew {firstTry} of {plural(data.cards.length, "card")} on the first try.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button onClick={reload}>
              <RotateCcwIcon aria-hidden="true" />
              Study again
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/decks/${data.deck.id}`}>Back to deck</Link>
            </Button>
          </div>
        </div>
        {missedCards.length > 0 && (
          <section aria-labelledby="missed-heading" className="flex flex-col gap-2">
            <h2 id="missed-heading" className="text-lg font-semibold">
              Cards to review
            </h2>
            <p className="text-sm text-muted-foreground">These will come up more often in your next sessions.</p>
            <ul className="flex flex-col gap-2">
              {missedCards.map((card) => (
                <li key={card.id} className="rounded-lg border bg-card p-3">
                  <p className="font-medium">{card.question}</p>
                  <p className="text-muted-foreground">{card.answer}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  if (!current) {
    return <PageLoading />;
  }

  const isRepeat = (missed.get(current.id) ?? 0) > 0;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      {backLink}
      <div className="grid gap-2">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span className="tabular-nums">
            Card {position + 1} of {queue.length}
          </span>
          <span className="tabular-nums">
            {known.size} known · {missed.size} missed
          </span>
        </div>
        <Progress value={(position / queue.length) * 100} aria-label="Session progress" />
      </div>

      <button
        type="button"
        onClick={() => setFlipped((value) => !value)}
        aria-label={flipped ? "Show question" : "Show answer"}
        className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-xl border bg-card p-8 text-center shadow-sm transition-shadow outline-none hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex items-center gap-2">
          <Badge variant="secondary">{flipped ? "Answer" : "Question"}</Badge>
          {isRepeat && <Badge variant="outline">Missed earlier</Badge>}
          {!isRepeat && current.missedRecently && <Badge variant="outline">Missed last time</Badge>}
        </span>
        <span aria-live="polite" className="text-xl font-medium text-balance break-words">
          {flipped ? current.answer : current.question}
        </span>
        {!flipped && <span className="text-sm text-muted-foreground">Click or press Space to flip</span>}
      </button>

      {flipped ? (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" size="lg" onClick={() => mark(false)}>
            <XIcon aria-hidden="true" />
            Missed it
          </Button>
          <Button size="lg" onClick={() => mark(true)}>
            <CheckIcon aria-hidden="true" />
            Knew it
          </Button>
        </div>
      ) : (
        <Button size="lg" variant="secondary" onClick={() => setFlipped(true)}>
          Show answer
        </Button>
      )}
      <p className="text-center text-xs text-muted-foreground">
        Shortcuts: Space flips the card, then K or the right arrow for known and M or the left arrow for missed.
      </p>
    </div>
  );
}
