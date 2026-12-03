import { LogOutIcon, UserIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/context/auth-context";
import { clearActiveRoom, loadActiveRoom } from "@/lib/activeRoom";
import { cn } from "@/lib/utils";

const navClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors hover:text-foreground",
    isActive ? "bg-secondary text-foreground" : "text-muted-foreground",
  );

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const inQuiz = location.pathname.startsWith("/quiz/");
  const activeRoom = inQuiz ? null : loadActiveRoom();
  const showRejoin = activeRoom !== null && activeRoom !== dismissed;

  const dismissRejoin = () => {
    clearActiveRoom();
    setDismissed(activeRoom);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-4">
            <Logo to={inQuiz ? location.pathname : user ? "/dashboard" : "/"} />
            {user && !inQuiz && (
              <nav aria-label="Main" className="flex items-center gap-1">
                <NavLink to="/dashboard" className={navClass}>
                  Dashboard
                </NavLink>
                <NavLink to="/generate" className={navClass}>
                  Generate
                </NavLink>
                <NavLink to="/quizzes" className={navClass}>
                  Quizzes
                </NavLink>
              </nav>
            )}
          </div>
          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" aria-label={`Account menu for ${user.name}`}>
                  <UserIcon aria-hidden="true" />
                  <span className="max-w-32 truncate">{user.name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{user.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={handleLogout}>
                  <LogOutIcon aria-hidden="true" />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : inQuiz ? null : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" asChild>
                <Link to="/login">Log in</Link>
              </Button>
              <Button size="sm" asChild>
                <Link to="/signup">Sign up</Link>
              </Button>
            </div>
          )}
        </div>
      </header>
      {showRejoin && (
        <div role="status" className="border-b bg-primary text-primary-foreground">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-2 text-sm">
            <span>
              You left quiz room <span className="font-mono font-semibold">{activeRoom}</span>. It may still be running, and
              your score is saved.
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <Button size="sm" variant="secondary" asChild>
                <Link to={`/quiz/${activeRoom}`}>Rejoin</Link>
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={dismissRejoin}>
                <XIcon aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      )}
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
