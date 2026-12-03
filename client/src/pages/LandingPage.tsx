import { BarChart3Icon, SparklesIcon, UsersIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { JoinRoomForm } from "@/components/JoinRoomForm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/auth-context";

const features = [
  {
    icon: SparklesIcon,
    title: "Notes in, flashcards out",
    body: "Paste or upload your lecture notes and get a deck of question and answer cards you can edit before saving.",
  },
  {
    icon: UsersIcon,
    title: "Quiz your friends live",
    body: "Share a room code. Everyone answers the same card against the clock, and the leaderboard updates after each one.",
  },
  {
    icon: BarChart3Icon,
    title: "Study what you miss",
    body: "Mark cards as known or missed. Cramly brings the missed ones back more often and tracks your accuracy per deck.",
  },
];

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="flex flex-col gap-16 py-8">
      <section className="flex flex-col items-center gap-6 text-center">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Turn your notes into flashcards, then quiz your friends.
        </h1>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {user ? (
            <Button size="lg" asChild>
              <Link to="/dashboard">Go to your dashboard</Link>
            </Button>
          ) : (
            <>
              <Button size="lg" asChild>
                <Link to="/signup">Get started free</Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link to="/login">Log in</Link>
              </Button>
            </>
          )}
        </div>
        <div className="w-full max-w-xs rounded-xl border bg-card p-4 text-left">
          <JoinRoomForm label="Have a room code? Join a game" />
        </div>
      </section>
      <section aria-label="What Cramly does" className="grid gap-4 sm:grid-cols-3">
        {features.map((feature) => (
          <Card key={feature.title}>
            <CardHeader>
              <feature.icon className="size-6 text-primary" aria-hidden="true" />
              <CardTitle>
                <h2>{feature.title}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground">{feature.body}</CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
