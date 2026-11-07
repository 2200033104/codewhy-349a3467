import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { getIntegrationStatus } from "@/lib/repos.functions";

export const Route = createFileRoute("/_app/settings")({
  head: () => ({
    meta: [
      { title: "Settings & Integrations — CODEWHY" },
      { name: "description", content: "Neo4j AuraDB and GitHub integration status and setup." },
      { property: "og:title", content: "Settings & Integrations — CODEWHY" },
      { property: "og:description", content: "Neo4j AuraDB and GitHub integration status and setup." },
    ],
  }),
  component: Settings,
});

function Status({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${ok ? "text-primary" : "text-destructive"}`}>
      {ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />} {label}
    </span>
  );
}

function Settings() {
  const { data, isLoading, refetch, isFetching } = useQuery({ queryKey: ["integrations"], queryFn: () => getIntegrationStatus() });
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Settings & integrations" right={<Button variant="outline" onClick={() => refetch()} disabled={isFetching}>{isFetching ? "Checking…" : "Re-check"}</Button>} />
      <section className="glass rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold">Neo4j AuraDB</h2>
          {isLoading ? <span className="text-sm text-muted-foreground">Checking…</span> : (
            <Status ok={Boolean(data?.neo4j.connected)} label={data?.neo4j.connected ? "Connected" : data?.neo4j.configured ? "Connection failed" : "Not configured"} />
          )}
        </div>
        {data?.neo4j.error ? <p className="mt-2 text-xs text-muted-foreground">{data.neo4j.error}</p> : null}
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Create a free instance at console.neo4j.io (AuraDB Free).</li>
          <li>Download the credentials file shown once at creation.</li>
          <li>Add secrets <code className="font-mono text-foreground">NEO4J_URI</code> (neo4j+s://…), <code className="font-mono text-foreground">NEO4J_USER</code> and <code className="font-mono text-foreground">NEO4J_PASSWORD</code> to the project.</li>
          <li>Click Re-check, then analyze a repository on Connect Repo.</li>
        </ol>
      </section>
      <section className="glass rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold">GitHub API</h2>
          {data?.github ? <Status ok label={`${data.github.remaining}/${data.github.limit} requests left`} /> : !isLoading ? <Status ok={false} label="Unreachable" /> : null}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Public repos work without a token (60 requests/hour, roughly one small repo). Add an optional <code className="font-mono text-foreground">GITHUB_TOKEN</code> secret for 5,000/hour.
        </p>
      </section>
      <section className="glass rounded-2xl p-5">
        <h2 className="font-display font-semibold">AI</h2>
        <p className="mt-2 text-sm text-muted-foreground">Answers and semantic embeddings use built-in Lovable AI — no key needed.</p>
      </section>
    </div>
  );
}
