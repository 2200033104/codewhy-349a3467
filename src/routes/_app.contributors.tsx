import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useRepoContext } from "@/components/repo-context";
import { RepoSelect } from "@/components/repo-picker";
import { GraphModeNote, PageHeader } from "@/components/shared";
import { getContributorsForRepo } from "@/lib/repos.functions";

export const Route = createFileRoute("/_app/contributors")({
  head: () => ({
    meta: [
      { title: "Contributors — CODEWHY" },
      { name: "description", content: "Contributor analytics from the knowledge graph." },
      { property: "og:title", content: "Contributors — CODEWHY" },
      { property: "og:description", content: "Contributor analytics from the knowledge graph." },
    ],
  }),
  component: Contributors,
});

function Contributors() {
  const { selected } = useRepoContext();
  const { data, isLoading, error } = useQuery({
    queryKey: ["contributors", selected?.id],
    queryFn: () => getContributorsForRepo({ data: { repoId: selected!.id } }),
    enabled: Boolean(selected),
  });
  const max = Math.max(1, ...(data ?? []).map((c) => c.commits));
  return (
    <div className="max-w-4xl">
      <PageHeader title="Contributors" subtitle="Who authored commits, opened PRs and issues." right={<RepoSelect />} />
      <GraphModeNote repo={selected} />
      {error ? <p className="text-sm text-destructive">{(error as Error).message}</p> : null}
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      <div className="glass mt-4 overflow-x-auto rounded-2xl">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr><th className="p-4">Developer</th><th className="p-4">Commits</th><th className="p-4">PRs</th><th className="p-4">Issues</th></tr>
          </thead>
          <tbody>
            {(data ?? []).map((c) => (
              <tr key={c.login} className="border-t border-glass-border">
                <td className="p-4"><a href={c.url ?? "#"} target="_blank" rel="noreferrer" className="hover:text-primary">{c.login}</a></td>
                <td className="p-4">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-28 rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${(c.commits / max) * 100}%` }} /></div>
                    <span className="font-mono">{c.commits}</span>
                  </div>
                </td>
                <td className="p-4 font-mono">{c.pulls}</td>
                <td className="p-4 font-mono">{c.issues}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
