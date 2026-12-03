import { Loader2Icon } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { FormField } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/api";
import type { DraftCard } from "@/lib/types";

interface CardFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: DraftCard;
  onSubmit: (card: DraftCard) => Promise<void>;
}

export function CardFormDialog({ open, onOpenChange, initial, onSubmit }: CardFormDialogProps) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const editing = Boolean(initial);

  useEffect(() => {
    if (open) {
      setQuestion(initial?.question ?? "");
      setAnswer(initial?.answer ?? "");
      setError(null);
    }
  }, [open, initial?.question, initial?.answer]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!question.trim() || !answer.trim()) {
      setError("A card needs both a question and an answer");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ question: question.trim(), answer: answer.trim() });
      onOpenChange(false);
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit card" : "Add a card"}</DialogTitle>
            <DialogDescription>Keep answers short. They become the choices in live quizzes.</DialogDescription>
          </DialogHeader>
          <FormField id="card-question" label="Question">
            <Textarea
              id="card-question"
              value={question}
              rows={3}
              maxLength={500}
              onChange={(event) => setQuestion(event.target.value)}
            />
          </FormField>
          <FormField id="card-answer" label="Answer">
            <Textarea
              id="card-answer"
              value={answer}
              rows={2}
              maxLength={500}
              onChange={(event) => setAnswer(event.target.value)}
            />
          </FormField>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {editing ? "Save changes" : "Add card"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
