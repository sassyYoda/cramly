import { Loader2Icon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";

export function JoinRoomForm({ label = "Join a quiz room" }: { label?: string }) {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setError("Room codes are 6 characters");
      return;
    }
    setChecking(true);
    setError(null);
    try {
      await api.get(`/quiz/rooms/${cleaned}`, true);
      navigate(`/quiz/${cleaned}`);
    } catch (joinError) {
      setError(errorMessage(joinError));
    } finally {
      setChecking(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-1.5">
      <Label htmlFor="room-code">{label}</Label>
      <div className="flex gap-2">
        <Input
          id="room-code"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          placeholder="ABC123"
          maxLength={6}
          autoComplete="off"
          spellCheck={false}
          className="font-mono tracking-widest uppercase"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "room-code-error" : undefined}
        />
        <Button type="submit" variant="secondary" disabled={checking}>
          {checking && <Loader2Icon className="animate-spin" aria-hidden="true" />}
          Join
        </Button>
      </div>
      {error && (
        <p id="room-code-error" role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
