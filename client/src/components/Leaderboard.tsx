import { CrownIcon, UserXIcon, WifiOffIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RoomPlayer } from "@/lib/types";
import { cn } from "@/lib/utils";

interface LeaderboardProps {
  players: RoomPlayer[];
  meId: string | undefined;
  hostId: string;
  showScores?: boolean;
  showGains?: boolean;
  answeredIds?: string[];
  onKick?: (userId: string) => void;
}

export function Leaderboard({ players, meId, hostId, showScores = true, showGains = false, answeredIds, onKick }: LeaderboardProps) {
  return (
    <ol className="flex flex-col gap-1.5">
      {players.map((player) => {
        const isMe = player.userId === meId;
        return (
          <li
            key={player.userId}
            className={cn(
              "flex items-center gap-3 rounded-lg border bg-card px-3 py-2",
              isMe && "border-primary/50 bg-primary/5",
              !player.connected && "opacity-60",
            )}
          >
            {showScores && (
              <span className="w-6 text-center font-semibold text-muted-foreground tabular-nums">
                <span className="sr-only">Rank </span>
                {player.rank}
              </span>
            )}
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="truncate font-medium">{player.name}</span>
              {isMe && <span className="text-sm text-muted-foreground">(you)</span>}
              {player.userId === hostId && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <CrownIcon className="size-3.5" aria-hidden="true" />
                  Host
                </span>
              )}
              {!player.connected && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <WifiOffIcon className="size-3.5" aria-hidden="true" />
                  Offline
                </span>
              )}
            </span>
            {answeredIds && (
              <span className="text-xs text-muted-foreground">
                {answeredIds.includes(player.userId) ? "Answered" : "Thinking"}
              </span>
            )}
            {showGains && player.lastPoints > 0 && (
              <span className="text-sm font-medium text-emerald-700 tabular-nums">+{player.lastPoints}</span>
            )}
            {onKick && !isMe && (
              <Button variant="ghost" size="sm" aria-label={`Remove ${player.name}`} onClick={() => onKick(player.userId)}>
                <UserXIcon aria-hidden="true" />
                Remove
              </Button>
            )}
            {showScores && (
              <span className="w-16 text-right font-semibold tabular-nums">
                {player.score}
                <span className="sr-only"> points</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
