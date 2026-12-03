import { Loader2Icon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { FormField, selectClass } from "@/components/FormField";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, errorMessage } from "@/lib/api";

interface HostQuizDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deckId: string;
  cardCount: number;
}

const TIME_LIMITS = [10, 15, 20, 30, 45];

export function HostQuizDialog({ open, onOpenChange, deckId, cardCount }: HostQuizDialogProps) {
  const navigate = useNavigate();
  const [timeLimit, setTimeLimit] = useState(20);
  const [questions, setQuestions] = useState(Math.min(cardCount, 10));
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const maxQuestions = Math.min(cardCount, 50);
  const questionChoices = [...new Set([5, 10, 15, 20, 30, 50].filter((value) => value < maxQuestions).concat(maxQuestions))];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const { code } = await api.post<{ code: string }>("/quiz/rooms", {
        deckId,
        timeLimitSeconds: timeLimit,
        cardCount: Math.min(questions, maxQuestions),
      });
      navigate(`/quiz/${code}`);
    } catch (createError) {
      setError(errorMessage(createError));
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={creating ? undefined : onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Host a live quiz</DialogTitle>
            <DialogDescription>
              You get a room code to share. Everyone answers the same multiple-choice question against the timer.
            </DialogDescription>
          </DialogHeader>
          <FormField id="quiz-questions" label="Number of questions">
            <select
              id="quiz-questions"
              className={selectClass}
              value={Math.min(questions, maxQuestions)}
              onChange={(event) => setQuestions(Number(event.target.value))}
            >
              {questionChoices.map((value) => (
                <option key={value} value={value}>
                  {value === cardCount ? `All ${value}` : value}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="quiz-time" label="Time per question">
            <select
              id="quiz-time"
              className={selectClass}
              value={timeLimit}
              onChange={(event) => setTimeLimit(Number(event.target.value))}
            >
              {TIME_LIMITS.map((value) => (
                <option key={value} value={value}>
                  {value} seconds
                </option>
              ))}
            </select>
          </FormField>
          {creating && (
            <p role="status" className="text-sm text-muted-foreground">
              Writing answer choices for your cards. This can take a few seconds.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={creating} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              Create room
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
