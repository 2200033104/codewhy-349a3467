import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useRepoContext } from "@/components/repo-context";
import { PageHeader, SampleBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ingestRepository, resumeRepository, type IngestResponse } from "@/lib/repos.functions";

export const Route = createFileRoute("/_app/connect")({
  head: () => ({
    meta: [
      { title: "Connect Repository — CODEWHY" },
      { name: "description", content: "Ingest a public GitHub repository into the Neo4j knowledge graph." },
      { property: "og:title", content: "Connect Repository — CODEWHY" },
      { property: "og:description", content: "Ingest a public GitHub repository into the Neo4j knowledge graph." },
    ],
  }),
  component: Connect,
});

export function parseRepoInput(input: string): string | null {
  const s = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m = s.match(/(?:github\.com\/)?([\w.-]+)\/([\w.-]+)$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

function Connect() {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<IngestResponse | null>(null);
  const ingest = useServerFn(ingestRepository);
  const resume = useServerFn(resumeRepository);
  const { repos, refresh, setSelectedId } = useRepoContext();
  const navigate = useNavigate();

  async function run(fullName: string, mode: "ingest" | "resume") {
    setBusy(`${mode}:${fullName}`);
    setResult(null);
    try {
      const res = mode === "ingest" ? await ingest({ data: { fullName } }) : await resume({ data: { fullName } });
      setResult(res);
      refresh();
      if (res.ok) {
        toast.success(mode === "resume" ? "Analysis resumed and completed" : "Knowledge graph built");
        if (res.repository) setSelectedId(res.repository.id);
      } else toast.error(res.error ?? "Ingestion failed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ingestion failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-4xl">
      <PageHeader title="Connect a repository" subtitle="Paste a public GitHub URL. CodeWhy fetches commits, PRs, issues, files and READMEs, then writes them into Neo4j." />
      <form
        className="glass flex flex-col gap-3 rounded-2xl p-5 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          const full = parseRepoInput(value);
          if (!full) return toast.error("Enter a URL like https://github.com/owner/repo");
          void run(full, "ingest");
        }}
      >
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://github.com/owner/repo" className="flex-1" />
        <Button type="submit" disabled={Boolean(busy)}>
          {busy?.startsWith("ingest") ? <><Loader2 className="animate-spin" /> Building graph…</> : "Analyze repository"}
        </Button>
      </form>
      {busy ? <p className="mt-3 text-sm text-muted-foreground">This can take a minute for larger repositories. Keep this tab open.</p> : null}

      {result ? (
        <div className={`mt-4 rounded-2xl border p-4 text-sm ${result.ok ? "border-primary/40 bg-primary/5" : "border-destructive/40 bg-destructive/5"}`}>
          {result.ok ? (
            <>
              <p className="font-semibold text-primary">Graph ready.</p>
              {result.stats ? (
                <p className="mt-1 text-muted-foreground">
                  {result.stats.commits} commits · {result.stats.pullRequests} PRs · {result.stats.issues} issues · {result.stats.files} files · {result.stats.decisions} decisions · {result.stats.relationships} relationships
                </p>
              ) : null}
              <Button className="mt-3" size="sm" onClick={() => navigate({ to: "/ask" })}>Ask CodeWhy</Button>
            </>
          ) : (
            <p className="text-destructive">{result.error}</p>
          )}
        </div>
      ) : null}

      <h2 className="mt-8 font-display text-lg font-semibold">Repositories</h2>
      <ul className="mt-3 space-y-2">
        {repos.map((r) => {
          const canResume = !r.isSample && ["interrupted", "failed", "ingesting"].includes(r.graphMode);
          return (
            <li key={r.id} className="glass flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="font-medium">{r.fullName}</span>
                <SampleBadge isSample={r.isSample} />
                <span className="font-mono text-xs text-muted-foreground">{r.graphMode}</span>
              </div>
              <div className="flex gap-2">
                {canResume ? (
                  <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => run(r.fullName, "resume")}>
                    {busy === `resume:${r.fullName}` ? <Loader2 className="animate-spin" /> : <RotateCcw />} Resume Analysis
                  </Button>
                ) : null}
                {!r.isSample ? (
                  <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => run(r.fullName, "ingest")}>Re-analyze</Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
