import { PlusIcon, SparklesIcon } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { DeckDetailsDialog } from "@/components/DeckDetailsDialog";
import { JoinRoomForm } from "@/components/JoinRoomForm";
import { PageError, PageLoading } from "@/components/PageState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/context/auth-context";
import { useAsync } from "@/hooks/useAsync";
import { api } from "@/lib/api";
import { formatDate, ordinal, plural } from "@/lib/format";
import type { Deck, Stats } from "@/lib/types";

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <Card size="sm">
      <CardContent>
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const { data: stats, error, loading, reload } = useAsync(() => api.get<Stats>("/stats"), []);

  if (loading && !stats) {
    return <PageLoading label="Loading your decks" />;
  }
  if (error || !stats) {
    return <PageError message={error ?? "Could not load your dashboard"} onRetry={reload} />;
  }

  const createDeck = async (values: { title: string; description: string }) => {
    const { deck } = await api.post<{ deck: Deck }>("/decks", values);
    toast.success("Deck created");
    navigate(`/decks/${deck.id}`);
  };

  const { totals } = stats;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Hi, {user?.name}</h1>
          <p className="text-muted-foreground">Here is where your studying stands.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setCreating(true)}>
            <PlusIcon aria-hidden="true" />
            New deck
          </Button>
          <Button asChild>
            <Link to="/generate">
              <SparklesIcon aria-hidden="true" />
              Generate from notes
            </Link>
          </Button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Decks studied" value={`${totals.decksStudied} of ${totals.decks}`} />
        <StatTile label="Cards reviewed" value={String(totals.reviews)} />
        <StatTile label="Accuracy" value={totals.accuracy === null ? "N/A" : `${totals.accuracy}%`} />
        <StatTile label="Quizzes played" value={String(totals.quizzesPlayed)} />
      </dl>

      <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
        <section aria-labelledby="decks-heading" className="flex flex-col gap-3">
          <h2 id="decks-heading" className="text-lg font-semibold">
            Your decks
          </h2>
          {stats.decks.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
                <p className="text-muted-foreground">
                  You have no decks yet. Paste your notes and Cramly will write the cards for you.
                </p>
                <Button asChild>
                  <Link to="/generate">Generate your first deck</Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {stats.decks.map((deck) => (
                <li key={deck.id}>
                  <Card className="relative h-full transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
                    <CardHeader>
                      <CardTitle>
                        <Link to={`/decks/${deck.id}`} className="outline-none after:absolute after:inset-0">
                          {deck.title}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        {plural(deck.cardCount, "card")} · {deck.lastStudiedAt ? `Last studied ${formatDate(deck.lastStudiedAt)}` : "Never studied"}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="mt-auto">
                      {deck.accuracy === null ? (
                        <p className="text-sm text-muted-foreground">Not studied yet</p>
                      ) : (
                        <div className="grid gap-1.5">
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Accuracy</span>
                            <span className="font-medium tabular-nums">{deck.accuracy}%</span>
                          </div>
                          <Progress value={deck.accuracy} aria-label={`${deck.title} accuracy`} />
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardContent>
              <JoinRoomForm />
            </CardContent>
          </Card>
          <section aria-labelledby="quizzes-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 id="quizzes-heading" className="text-lg font-semibold">
                Recent quizzes
              </h2>
              {stats.quizzes.length > 0 && (
                <Link to="/quizzes" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                  View all
                </Link>
              )}
            </div>
            {stats.quizzes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No quizzes yet. Open a deck and host a room to play with friends.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {stats.quizzes.map((quiz) => (
                  <li key={quiz.id} className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{quiz.deckTitle}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(quiz.endedAt)} · {quiz.score} pts
                      </p>
                    </div>
                    <Badge variant={quiz.rank === 1 ? "default" : "secondary"}>
                      {ordinal(quiz.rank)} of {quiz.playerCount}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <DeckDetailsDialog
        open={creating}
        onOpenChange={setCreating}
        heading="New deck"
        submitLabel="Create deck"
        onSubmit={createDeck}
      />
    </div>
  );
}
