import { Link } from "react-router-dom";
import { JoinRoomForm } from "@/components/JoinRoomForm";
import { PageError, PageLoading } from "@/components/PageState";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useAsync } from "@/hooks/useAsync";
import { api } from "@/lib/api";
import { formatDate, ordinal } from "@/lib/format";
import type { QuizHistoryEntry } from "@/lib/types";

export function QuizHistoryPage() {
  const { data, error, loading, reload } = useAsync(() => api.get<{ quizzes: QuizHistoryEntry[] }>("/quiz/history"), []);

  if (loading && !data) {
    return <PageLoading label="Loading quiz history" />;
  }
  if (error || !data) {
    return <PageError message={error ?? "Could not load your quiz history"} onRetry={reload} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Live quizzes</h1>
          <p className="text-muted-foreground">Join a room with a code, or look back at how past rounds went.</p>
        </div>
        <div className="w-full sm:w-72">
          <JoinRoomForm />
        </div>
      </div>
      {data.quizzes.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            You have not finished a quiz yet. Open one of your{" "}
            <Link to="/dashboard" className="font-medium text-primary underline-offset-4 hover:underline">
              decks
            </Link>{" "}
            and host a room to get started.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">Past quiz results</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Deck</th>
                <th scope="col" className="px-3 py-2 font-medium">Date</th>
                <th scope="col" className="px-3 py-2 font-medium">Place</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Correct</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Score</th>
              </tr>
            </thead>
            <tbody>
              {data.quizzes.map((quiz) => (
                <tr key={quiz.id} className="border-b last:border-0">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    {quiz.deckTitle}
                    {quiz.wasHost && <span className="ml-2 text-xs font-normal text-muted-foreground">Hosted</span>}
                  </th>
                  <td className="px-3 py-2 text-muted-foreground">{formatDate(quiz.endedAt)}</td>
                  <td className="px-3 py-2">
                    <Badge variant={quiz.rank === 1 ? "default" : "secondary"}>
                      {ordinal(quiz.rank)} of {quiz.playerCount}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {quiz.correctCount}/{quiz.totalCards}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{quiz.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
