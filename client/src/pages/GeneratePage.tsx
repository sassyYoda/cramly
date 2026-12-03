import { FileTextIcon, Loader2Icon, PlusIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { FormField, selectClass } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import { Card as Panel, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAsync } from "@/hooks/useAsync";
import { api, errorMessage } from "@/lib/api";
import { plural } from "@/lib/format";
import type { Deck, DraftCard } from "@/lib/types";

interface Draft extends DraftCard {
  key: number;
}

const MAX_NOTES = 60000;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function GeneratePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const targetDeckId = params.get("deck");
  const target = useAsync(
    () => (targetDeckId ? api.get<{ deck: Deck }>(`/decks/${targetDeckId}`) : Promise.resolve(null)),
    [targetDeckId],
  );
  const [source, setSource] = useState("paste");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [count, setCount] = useState("auto");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(0);
  const resultsRef = useRef<HTMLHeadingElement>(null);

  const targetDeck = target.data?.deck ?? null;

  const withKeys = (cards: DraftCard[]): Draft[] =>
    cards.map((card) => {
      nextKey.current += 1;
      return { ...card, key: nextKey.current };
    });

  const handleGenerate = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const form = new FormData();
    if (source === "paste") {
      if (notes.trim().length < 30) {
        setError("Paste at least a few sentences of notes.");
        return;
      }
      form.append("notes", notes);
    } else {
      if (!file) {
        setError("Choose a .txt, .md, or .pdf file first.");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError("That file is larger than 5 MB.");
        return;
      }
      form.append("file", file);
    }
    if (count !== "auto") {
      form.append("count", count);
    }
    setGenerating(true);
    try {
      const result = await api.upload<{ title: string; cards: DraftCard[] }>("/generate", form);
      setDrafts(withKeys(result.cards));
      setTitle((current) => current || result.title);
      requestAnimationFrame(() => resultsRef.current?.focus());
    } catch (generateError) {
      setError(errorMessage(generateError));
    } finally {
      setGenerating(false);
    }
  };

  const updateDraft = (key: number, field: keyof DraftCard, value: string) => {
    setDrafts((current) => current?.map((draft) => (draft.key === key ? { ...draft, [field]: value } : draft)) ?? null);
  };

  const removeDraft = (key: number) => {
    setDrafts((current) => current?.filter((draft) => draft.key !== key) ?? null);
  };

  const addDraft = () => {
    setDrafts((current) => [...(current ?? []), ...withKeys([{ question: "", answer: "" }])]);
  };

  const handleSave = async () => {
    const cards = (drafts ?? [])
      .map((draft) => ({ question: draft.question.trim(), answer: draft.answer.trim() }))
      .filter((card) => card.question || card.answer);
    if (cards.length === 0) {
      toast.error("There are no cards to save.");
      return;
    }
    if (cards.some((card) => !card.question || !card.answer)) {
      toast.error("Every card needs both a question and an answer. Fill in or remove the incomplete ones.");
      return;
    }
    if (!targetDeck && !title.trim()) {
      toast.error("Give the deck a title.");
      return;
    }
    setSaving(true);
    try {
      if (targetDeck) {
        await api.post(`/decks/${targetDeck.id}/cards/bulk`, { cards });
        toast.success(`Added ${plural(cards.length, "card")} to ${targetDeck.title}`);
        navigate(`/decks/${targetDeck.id}`);
      } else {
        const { deck } = await api.post<{ deck: Deck }>("/decks", { title: title.trim(), cards });
        toast.success(`Saved ${plural(cards.length, "card")}`);
        navigate(`/decks/${deck.id}`);
      }
    } catch (saveError) {
      toast.error(errorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Generate flashcards from notes</h1>
        <p className="text-muted-foreground">
          {targetDeck ? (
            <>
              New cards will be added to{" "}
              <Link to={`/decks/${targetDeck.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                {targetDeck.title}
              </Link>
              .
            </>
          ) : (
            "Paste or upload your notes. You can review and edit every card before anything is saved."
          )}
        </p>
      </div>

      <Panel>
        <CardContent>
          <form onSubmit={handleGenerate} className="grid gap-4">
            <Tabs value={source} onValueChange={setSource}>
              <TabsList>
                <TabsTrigger value="paste">Paste notes</TabsTrigger>
                <TabsTrigger value="upload">Upload a file</TabsTrigger>
              </TabsList>
              <TabsContent value="paste" className="grid gap-1.5">
                <Label htmlFor="notes">Your notes</Label>
                <Textarea
                  id="notes"
                  value={notes}
                  rows={10}
                  maxLength={MAX_NOTES}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Paste a lecture, a chapter summary, or your own outline."
                  className="max-h-96"
                  aria-describedby="notes-count"
                />
                <p id="notes-count" className="text-xs text-muted-foreground tabular-nums">
                  {notes.length.toLocaleString()} of {MAX_NOTES.toLocaleString()} characters
                </p>
              </TabsContent>
              <TabsContent value="upload" className="grid gap-1.5">
                <Label htmlFor="notes-file">Notes file</Label>
                <Input
                  id="notes-file"
                  type="file"
                  accept=".txt,.md,.markdown,.pdf,text/plain,text/markdown,application/pdf"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  aria-describedby="notes-file-hint"
                />
                <p id="notes-file-hint" className="text-xs text-muted-foreground">
                  Text, Markdown, or PDF, up to 5 MB.
                </p>
                {file && (
                  <p className="flex items-center gap-1.5 text-sm">
                    <FileTextIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                    {file.name}
                  </p>
                )}
              </TabsContent>
            </Tabs>
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-44">
                <FormField id="card-count" label="How many cards">
                  <select
                    id="card-count"
                    className={selectClass}
                    value={count}
                    onChange={(event) => setCount(event.target.value)}
                  >
                    <option value="auto">Let Cramly decide</option>
                    {[5, 10, 15, 20, 30, 40].map((value) => (
                      <option key={value} value={value}>
                        {value} cards
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
              <Button type="submit" disabled={generating}>
                {generating ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <SparklesIcon aria-hidden="true" />}
                {generating ? "Writing cards" : drafts ? "Generate again" : "Generate cards"}
              </Button>
            </div>
            {generating && (
              <p role="status" className="text-sm text-muted-foreground">
                Reading your notes. This usually takes 10 to 30 seconds.
              </p>
            )}
            {error && (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </form>
        </CardContent>
      </Panel>

      {drafts && (
        <section aria-labelledby="drafts-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="drafts-heading" ref={resultsRef} tabIndex={-1} className="text-lg font-semibold outline-none">
                Review {plural(drafts.length, "card")}
              </h2>
              <p className="text-sm text-muted-foreground">Edit anything that looks off, and remove cards you do not want.</p>
            </div>
            {!targetDeck && (
              <div className="w-full sm:w-72">
                <FormField id="new-deck-title" label="Deck title">
                  <Input
                    id="new-deck-title"
                    value={title}
                    maxLength={100}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </FormField>
              </div>
            )}
          </div>
          <ol className="flex flex-col gap-3">
            {drafts.map((draft, index) => (
              <li key={draft.key} className="grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-[1fr_1fr_auto]">
                <div className="grid gap-1.5">
                  <Label htmlFor={`draft-q-${draft.key}`}>Question {index + 1}</Label>
                  <Textarea
                    id={`draft-q-${draft.key}`}
                    value={draft.question}
                    rows={2}
                    maxLength={500}
                    onChange={(event) => updateDraft(draft.key, "question", event.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`draft-a-${draft.key}`}>Answer {index + 1}</Label>
                  <Textarea
                    id={`draft-a-${draft.key}`}
                    value={draft.answer}
                    rows={2}
                    maxLength={500}
                    onChange={(event) => updateDraft(draft.key, "answer", event.target.value)}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="sm:mt-6"
                  aria-label={`Remove card ${index + 1}`}
                  onClick={() => removeDraft(draft.key)}
                >
                  <Trash2Icon aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="outline" onClick={addDraft}>
              <PlusIcon aria-hidden="true" />
              Add a card
            </Button>
            <Button onClick={handleSave} disabled={saving || drafts.length === 0}>
              {saving && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {targetDeck ? `Add to ${targetDeck.title}` : "Save deck"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
