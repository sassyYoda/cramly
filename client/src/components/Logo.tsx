import { Link } from "react-router-dom";

export function Logo({ to = "/" }: { to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2 rounded-md text-lg font-semibold tracking-tight">
      <span aria-hidden="true" className="relative block size-6">
        <span className="absolute bottom-0 left-0 h-4 w-4.5 rounded-sm bg-primary/30" />
        <span className="absolute top-0 right-0 h-4 w-4.5 rounded-sm bg-primary" />
      </span>
      Cramly
    </Link>
  );
}
