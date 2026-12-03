import {
  ArrowLeftIcon,
  CopyIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CardFormDialog } from "@/components/CardFormDialog";
import { DeckDetailsDialog } from "@/components/DeckDetailsDialog";
import { HostQuizDialog } from "@/components/HostQuizDialog";
import { PageError, PageLoading } from "@/components/PageState";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card as Panel, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAsync } from "@/hooks/useAsync";
import { api, errorMessage } from "@/lib/api";
import { plural } from "@/lib/format";
import type { Card, Deck, DraftCard } from "@/lib/types";

interface DeckPayload {
  deck: Deck;
  cards: Card[];
}

type Confirmation = { kind: "deck" } | { kind: "card"; card: Card } | null;

export function DeckEditorPage() {
  const { deckId = "" } = useParams();
  const navigate = useNavigate();
  const { data, error, loading, reload, setData } = useAsync(() => api.get<DeckPayload>(`/decks/${deckId}`), [deckId]);
  const [editingDetails, setEditingDetails] = useState(false);
  const [cardDialog, setCardDialog] = useState<{ card?: Card } | null>(null);
  const [hosting, setHosting] = useState(false);
  const [confirming, setConfirming] = useState<Confirmation>(null);

  if (loading && !data) {
    return <PageLoading label="Loading deck" />;
  }
  if (error || !data) {
    return <PageError message={error ?? "Could not load this deck"} onRetry={reload} />;
  }

  const { deck, cards } = data;
  const shareUrl = `${window.location.origin}/shared/${deck.shareId}`;

  const saveDetails = async (values: { title: string; description: string }) => {
    const updated = await api.patch<{ deck: Deck }>(`/decks/${deck.id}`, values);
    setData((current) => ({ ...current, deck: updated.deck }));
    toast.success("Deck updated");
  };

  const togglePublic = async (isPublic: boolean) => {
    setData((current) => ({ ...current, deck: { ...current.deck, isPublic } }));
    try {
      await api.patch(`/decks/${deck.id}`, { isPublic });
      toast.success(isPublic ? "Anyone with the link can view this deck" : "Deck is private again");
    } catch (toggleError) {
      setData((current) => ({ ...current, deck: { ...current.deck, isPublic: !isPublic } }));
      toast.error(errorMessage(toggleError));
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Share link copied");
    } catch {
      toast.error("Could not copy. Select the link and copy it manually.");
    }
  };

  const saveCard = async (values: DraftCard) => {
    const existing = cardDialog?.card;
    if (existing) {
      const { card } = await api.patch<{ card: Card }>(`/cards/${existing.id}`, values);
      setData((current) => ({
        ...current,
        cards: current.cards.map((item) => (item.id === card.id ? card : item)),
      }));
      toast.success("Card updated");
    } else {
      const { card } = await api.post<{ card: Card }>(`/decks/${deck.id}/cards`, values);
      setData((current) => ({
        deck: { ...current.deck, cardCount: current.deck.cardCount + 1 },
        cards: [...current.cards, card],
      }));
      toast.success("Card added");
    }
  };

  const confirmDelete = async () => {
    const target = confirming;
    setConfirming(null);
    if (!target) {
      return;
    }
    try {
      if (target.kind === "deck") {
        await api.delete(`/decks/${deck.id}`);
        toast.success("Deck deleted");
        navigate("/dashboard");
      } else {
        await api.delete(`/cards/${target.card.id}`);
        setData((current) => ({
          deck: { ...current.deck, cardCount: current.deck.cardCount - 1 },
          cards: current.cards.filter((item) => item.id !== target.card.id),
        }));
        toast.success("Card removed");
      }
    } catch (deleteError) {
      toast.error(errorMessage(deleteError));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/dashboard"
        className="flex w-fit items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
        All decks
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{deck.title}</h1>
          {deck.description && <p className="mt-1 text-muted-foreground">{deck.description}</p>}
          <p className="mt-1 text-sm text-muted-foreground">{plural(cards.length, "card")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditingDetails(true)}>
            <PencilIcon aria-hidden="true" />
            Rename
          </Button>
          <Button variant="outline" size="sm" onClick={() => setConfirming({ kind: "deck" })}>
            <Trash2Icon aria-hidden="true" />
            Delete
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {cards.length > 0 ? (
          <Button asChild>
            <Link to={`/decks/${deck.id}/study`}>
              <PlayIcon aria-hidden="true" />
              Study
            </Link>
          </Button>
        ) : (
          <Button disabled>
            <PlayIcon aria-hidden="true" />
            Study
          </Button>
        )}
        <Button variant="secondary" disabled={cards.length < 2} onClick={() => setHosting(true)}>
          <UsersIcon aria-hidden="true" />
          Host live quiz
        </Button>
        <Button variant="outline" asChild>
          <Link to={`/generate?deck=${deck.id}`}>
            <SparklesIcon aria-hidden="true" />
            Generate from notes
          </Link>
        </Button>
        <Button variant="outline" onClick={() => setCardDialog({})}>
          <PlusIcon aria-hidden="true" />
          Add card
        </Button>
      </div>
      {cards.length < 2 && (
        <p className="text-sm text-muted-foreground">Add at least 2 cards to host a live quiz.</p>
      )}

      <Panel>
        <CardContent className="grid gap-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="deck-public">Share by link</Label>
              <p className="text-sm text-muted-foreground">
                {deck.isPublic ? "Anyone with the link can view and copy this deck." : "Only you can see this deck."}
              </p>
            </div>
            <Switch id="deck-public" checked={deck.isPublic} onCheckedChange={togglePublic} />
          </div>
          {deck.isPublic && (
            <div className="flex gap-2">
              <Input readOnly value={shareUrl} aria-label="Share link" onFocus={(event) => event.target.select()} />
              <Button variant="outline" onClick={copyLink}>
                <CopyIcon aria-hidden="true" />
                Copy
              </Button>
            </div>
          )}
        </CardContent>
      </Panel>

      <section aria-labelledby="cards-heading" className="flex flex-col gap-3">
        <h2 id="cards-heading" className="text-lg font-semibold">
          Cards
        </h2>
        {cards.length === 0 ? (
          <Panel>
            <CardContent className="py-8 text-center text-muted-foreground">
              This deck is empty. Add a card by hand or generate a set from your notes.
            </CardContent>
          </Panel>
        ) : (
          <ol className="flex flex-col gap-2">
            {cards.map((card, index) => (
              <li key={card.id} className="flex items-start gap-3 rounded-lg border bg-card p-3">
                <span className="mt-0.5 w-6 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
                  {index + 1}
                </span>
                <div className="grid min-w-0 flex-1 gap-1 sm:grid-cols-2 sm:gap-4">
                  <p className="font-medium break-words">{card.question}</p>
                  <p className="text-muted-foreground break-words">{card.answer}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit card ${index + 1}`}
                    onClick={() => setCardDialog({ card })}
                  >
                    <PencilIcon aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete card ${index + 1}`}
                    onClick={() => setConfirming({ kind: "card", card })}
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <DeckDetailsDialog
        open={editingDetails}
        onOpenChange={setEditingDetails}
        heading="Rename deck"
        submitLabel="Save"
        initial={{ title: deck.title, description: deck.description }}
        onSubmit={saveDetails}
      />
      <CardFormDialog
        open={cardDialog !== null}
        onOpenChange={(open) => !open && setCardDialog(null)}
        initial={cardDialog?.card}
        onSubmit={saveCard}
      />
      <HostQuizDialog open={hosting} onOpenChange={setHosting} deckId={deck.id} cardCount={cards.length} />
      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirming?.kind === "deck" ? "Delete this deck?" : "Delete this card?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirming?.kind === "deck"
                ? `"${deck.title}" and its ${plural(cards.length, "card")} will be removed along with their study history. This cannot be undone.`
                : "The card and its study history will be removed. This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
