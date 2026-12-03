import { useEffect, useState } from "react";

export function useCountdown(endsAt: number | null, clockOffset: number): number {
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (endsAt === null) {
      setRemaining(0);
      return;
    }
    const tick = () => setRemaining(Math.max(0, endsAt - (Date.now() + clockOffset)));
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [endsAt, clockOffset]);

  return remaining;
}
