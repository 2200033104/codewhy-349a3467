import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { RepositoryDTO } from "@/lib/repos.functions";

export function SampleBadge({ isSample, className }: { isSample: boolean; className?: string }) {
  return isSample ? (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300",
        className,
      )}
      title="This dataset is bundled sample data, not a real connected repository."
    >
      Sample data
    </span>
  ) : (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary",
        className,
      )}
    >
      Live repo
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  accent,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  accent?: "cyan" | "blue" | "rose" | "amber";
}) {
  return (
    <div className="glass rounded-2xl p-4 transition-transform hover:-translate-y-0.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
        {icon ? (
          <span
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-lg",
              accent === "blue" && "bg-accent/15 text-accent",
              accent === "rose" && "bg-destructive/15 text-destructive",
              accent === "amber" && "bg-amber-400/15 text-amber-300",
              (!accent || accent === "cyan") && "bg-primary/12 text-primary",
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-2 font-display text-3xl font-bold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {right}
    </div>
  );
}

export function RepoPicker() {
  return null; // rendered via components/RepoPicker below (kept for layout flexibility)
}

export function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-secondary">
        <div
          className={cn(
            "h-full rounded-full",
            pct >= 70 ? "bg-primary" : pct >= 45 ? "bg-accent" : "bg-muted-foreground/50",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="font-mono text-xs text-muted-foreground">{pct}%</span>
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="glass flex flex-col items-center rounded-2xl px-6 py-12 text-center">
      <p className="font-display text-lg font-semibold">{title}</p>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function GraphModeNote({ repo }: { repo: RepositoryDTO | null }) {
  if (!repo) return null;
  if (repo.isSample) {
    return (
      <p className="text-xs text-amber-300/90">
        Showing the bundled sample dataset. Connect a real GitHub repository to build a live graph.
      </p>
    );
  }
  if (repo.graphMode === "neo4j") return null;
  if (repo.graphMode === "interrupted" || repo.graphMode === "failed" || repo.graphMode === "ingesting") {
    return <p className="text-xs text-amber-300/90">Ingestion is not finished for this repository yet.</p>;
  }
  return <p className="text-xs text-amber-300/90">This repository has not been ingested into Neo4j yet.</p>;
}
