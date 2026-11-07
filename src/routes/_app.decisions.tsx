import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useRepoContext } from "@/components/repo-context";
import { RepoSelect } from "@/components/repo-picker";
import { ConfidenceBar, EmptyState, GraphModeNote, PageHeader } from "@/components/shared";
import { getDecisionsForRepo } from "@/lib/repos.functions";

export const Route = createFileRoute("/_app/decisions")({
  head: () => ({
    meta: [
      { title: "Decisions Timeline — CODEWHY" },
      { name: "description", content: "Engineering decisions and supersession history." },
      { property: "og:title", content: "Decisions Timeline — CODEWHY" },
      { property: "og:description", content: "Engineering decisions and supersession history." },
    ],
  }),
  component: Decisions,
});

function Decisions() {
  const { selected } = useRepoContext();
  const { data, isLoading, error } = useQuery({
    queryKey: ["decisions", selected?.id],
    queryFn: () => getDecisionsForRepo({ data: { repoId: selected!.id } }),
    enabled: Boolean(selected),
  });
  return (
    <div className="max-w-4xl">
      <PageHeader title="Decisions & supersession" subtitle="Detected from commits, PRs and issues. Superseded decisions show what replaced them." right={<RepoSelect />} />
      <GraphModeNote repo={selected} />
      {error ? <p className="text-sm text-destructive">{(error as Error).message}</p> : null}
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {data && !data.length ? <EmptyState title="No decisions found" body="No decision-like commits, PRs or issues were detected in this history." /> : null}
      <ol className="relative mt-4 space-y-4 border-l border-glass-border pl-6">
        {(data ?? []).map((d) => (
          <li key={d.id} className="glass relative rounded-2xl p-5">
            <span className={`absolute -left-[31px] top-6 h-3 w-3 rounded-full ${d.supersededBy ? "bg-amber-400" : "bg-primary"}`} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-semibold">{d.title}</h3>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${d.supersededBy ? "bg-amber-400/15 text-amber-300" : "bg-primary/12 text-primary"}`}>
                {d.supersededBy ? "Superseded" : "Active"}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{d.date?.slice(0, 10)}{d.author ? ` · ${d.author}` : ""}</p>
            <p className="mt-2 text-sm text-muted-foreground">{d.description}</p>
            {d.supersededBy ? <p className="mt-2 text-sm">Replaced by <span className="text-primary">{d.supersededBy.title}</span></p> : null}
            {d.supersedes ? <p className="mt-2 text-sm">Supersedes <span className="text-amber-300">{d.supersedes.title}</span></p> : null}
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <ConfidenceBar value={d.confidence} />
              {d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="text-xs text-primary">Source ↗</a> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
