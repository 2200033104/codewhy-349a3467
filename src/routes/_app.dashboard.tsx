import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { GitCommit, Network, Share2, Siren } from "lucide-react";
import { useRepoContext } from "@/components/repo-context";
import { RepoSelect } from "@/components/repo-picker";
import { ConfidenceBar, EmptyState, GraphModeNote, PageHeader, StatCard } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { getDashboardData } from "@/lib/repos.functions";

export const Route = createFileRoute("/_app/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — CODEWHY" },
      { name: "description", content: "Repository and knowledge graph analytics." },
      { property: "og:title", content: "Dashboard — CODEWHY" },
      { property: "og:description", content: "Repository and knowledge graph analytics." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { selected, loading } = useRepoContext();
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard", selected?.id],
    queryFn: () => getDashboardData({ data: { repoId: selected!.id } }),
    enabled: Boolean(selected),
  });

  if (!loading && !selected)
    return <EmptyState title="No repositories yet" body="Connect a public GitHub repository to begin." action={<Button asChild><Link to="/connect">Connect repo</Link></Button>} />;

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={selected?.description ?? undefined} right={<RepoSelect />} />
      <GraphModeNote repo={selected} />
      {error ? <p className="mt-4 text-sm text-destructive">{(error as Error).message}</p> : null}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Graph nodes" value={isLoading ? "…" : data?.overview.nodeCount ?? 0} icon={<Network className="h-4 w-4" />} />
        <StatCard label="Relationships" value={isLoading ? "…" : data?.overview.edgeCount ?? 0} accent="blue" icon={<Share2 className="h-4 w-4" />} />
        <StatCard label="Commits" value={isLoading ? "…" : data?.overview.commits ?? 0} icon={<GitCommit className="h-4 w-4" />} />
        <StatCard label="Incidents" value={isLoading ? "…" : data?.overview.incidents ?? 0} accent="rose" icon={<Siren className="h-4 w-4" />} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="glass rounded-2xl p-5">
          <h2 className="font-display font-semibold">Recent activity</h2>
          <ul className="mt-3 space-y-2">
            {(data?.activity ?? []).map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 text-sm">
                <a href={a.url ?? "#"} target="_blank" rel="noreferrer" className="hover:text-primary">
                  <span className="mr-2 font-mono text-xs text-muted-foreground">{a.type}</span>{a.title}
                </a>
                <span className="shrink-0 text-xs text-muted-foreground">{a.date?.slice(0, 10)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="glass rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold">Key decisions</h2>
            <Link to="/decisions" className="text-xs text-primary">View timeline</Link>
          </div>
          <ul className="mt-3 space-y-3">
            {(data?.decisions ?? []).map((d) => (
              <li key={d.id} className="text-sm">
                <p className="font-medium">{d.title}{d.supersededBy ? <span className="ml-2 text-xs text-amber-300">superseded</span> : null}</p>
                <ConfidenceBar value={d.confidence} />
              </li>
            ))}
            {data && !data.decisions.length ? <p className="text-sm text-muted-foreground">No decisions detected yet.</p> : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
