import { Outlet, Link, createFileRoute, useRouterState } from "@tanstack/react-router";
import { GitBranch, Network as GraphNetwork, LayoutDashboard, MessagesSquare, Plug, Settings, Share2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { RepoProvider } from "@/components/repo-context";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/connect", label: "Connect Repo", icon: Plug },
  { to: "/ask", label: "Ask CodeWhy", icon: MessagesSquare },
  { to: "/graph", label: "Knowledge Graph", icon: GraphNetwork },
  { to: "/decisions", label: "Decisions", icon: Share2 },
  { to: "/contributors", label: "Contributors", icon: Users },
  { to: "/settings", label: "Settings", icon: Settings },
];

function Wordmark() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 ring-1 ring-primary/40">
        <GitBranch className="h-4.5 w-4.5 text-primary" />
        <span className="absolute inset-0 rounded-xl bg-primary/20 blur-md" aria-hidden />
      </span>
      <span className="font-display text-lg font-bold tracking-tight">
        CODE<span className="text-primary">WHY</span>
      </span>
    </Link>
  );
}

function AppLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <RepoProvider>
      <div className="flex min-h-screen">
        {/* Sidebar */}
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-glass-border glass-strong px-4 py-5 lg:flex">
          <Wordmark />
          <nav className="mt-8 flex flex-1 flex-col gap-1">
            {NAV.map(({ to, label, icon: Icon }) => {
              const active = pathname === to || pathname.startsWith(`${to}/`);
              return (
                <Link
                  key={to}
                  to={to}
                  className={cn(
                    "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-primary/12 text-primary ring-1 ring-primary/30"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  <Icon className={cn("h-4 w-4", active && "text-primary")} />
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="rounded-lg border border-glass-border bg-secondary/50 p-3 text-xs text-muted-foreground">
            <p className="font-display font-semibold text-foreground">Team HACKYI6D</p>
            <p className="mt-0.5">HackFront India 2026 · Neo4j track</p>
          </div>
        </aside>

        {/* Mobile top bar */}
        <div className="fixed inset-x-0 top-0 z-40 flex items-center justify-between border-b border-glass-border glass-strong px-4 py-3 lg:hidden">
          <Wordmark />
          <nav className="flex gap-1 overflow-x-auto">
            {NAV.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                aria-label={label}
                className={cn(
                  "rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-foreground",
                  pathname === to && "bg-primary/12 text-primary",
                )}
              >
                <Icon className="h-4 w-4" />
              </Link>
            ))}
          </nav>
        </div>

        <main className="min-w-0 flex-1 px-4 pb-16 pt-20 lg:pl-68 lg:pr-8 lg:pt-8">
          <Outlet />
        </main>
      </div>
    </RepoProvider>
  );
}
