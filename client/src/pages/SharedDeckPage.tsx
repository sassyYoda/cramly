import { CopyPlusIcon, Loader2Icon } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { PageError, PageLoading } from "@/components/PageState";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { useAsync } from "@/hooks/useAsync";
import { api, errorMessage } from "@/lib/api";
import { plural } from "@/lib/format";
import type { Card, Deck, SharedDeck } from "@/lib/types";

export function SharedDeckPage() {
  const { shareId = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [copying, setCopying] = useState(false);
  const { data, error, loading, reload } = useAsync(
    () => api.get<{ deck: SharedDeck; cards: Card[] }>(`/shared/${shareId}`, true),
    [shareId],
  );

  if (loading && !data) {
    return <PageLoading label="Loading shared deck" />;
  }
  if (error || !data) {
    return <PageError message={error ?? "Could not load this deck"} onRetry={reload} />;
  }

  const copyDeck = async () => {
    setCopying(true);
    try {
      const { deck } = await api.post<{ deck: Deck }>(`/shared/${shareId}/copy`);
      toast.success("Copied to your decks");
      navigate(`/decks/${deck.id}`);
    } catch (copyError) {
      toast.error(errorMessage(copyError));
      setCopying(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{data.deck.title}</h1>
          {data.deck.description && <p className="mt-1 text-muted-foreground">{data.deck.description}</p>}
          <p className="mt-1 text-sm text-muted-foreground">
            Shared by {data.deck.ownerName} · {plural(data.deck.cardCount, "card")}
          </p>
        </div>
        {user ? (
          <Button onClick={copyDeck} disabled={copying}>
            {copying ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <CopyPlusIcon aria-hidden="true" />}
            Copy to my decks
          </Button>
        ) : (
          <Button asChild>
            <Link to="/login" state={{ from: location.pathname }}>
              Log in to copy this deck
            </Link>
          </Button>
        )}
      </div>
      {data.cards.length === 0 ? (
        <p className="text-muted-foreground">This deck has no cards yet.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {data.cards.map((card, index) => (
            <li key={card.id} className="flex items-start gap-3 rounded-lg border bg-card p-3">
              <span className="mt-0.5 w-6 shrink-0 text-right text-sm text-muted-foreground tabular-nums">{index + 1}</span>
              <div className="grid min-w-0 flex-1 gap-1 sm:grid-cols-2 sm:gap-4">
                <p className="font-medium break-words">{card.question}</p>
                <p className="text-muted-foreground break-words">{card.answer}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
