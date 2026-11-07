import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, GitBranch, GitCommit, History, MessagesSquare, Network, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CODEWHY — Discover the Reason Behind Every Decision" },
      { name: "description", content: "GraphRAG on Neo4j that explains why code exists using commits, PRs, issues, decisions and developers." },
      { property: "og:title", content: "CODEWHY — Beyond Code Search" },
      { property: "og:description", content: "Evidence-backed answers about why your code looks the way it does." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  { icon: GitBranch, title: "GitHub ingestion", body: "Pull commits, PRs, issues, files and READMEs from any public repo." },
  { icon: Network, title: "Neo4j knowledge graph", body: "Repository, File, Function, Commit, PR, Issue, Decision, Incident, Developer nodes." },
  { icon: MessagesSquare, title: "Ask CodeWhy", body: "GraphRAG answers with commit IDs, dates, contributors and source links." },
  { icon: History, title: "Decision supersession", body: "See which decisions replaced others, with confidence indicators." },
  { icon: ShieldCheck, title: "No invented answers", body: "Refuses when graph evidence is insufficient." },
  { icon: GitCommit, title: "Resumable analysis", body: "Interrupted ingestion continues without duplicate records." },
];

function Landing() {
  return (
    <div className="grid-bg min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <span className="font-display text-xl font-bold">CODE<span className="text-primary">WHY</span></span>
        <Button asChild variant="outline"><Link to="/dashboard">Open app</Link></Button>
      </header>
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 text-center">
        <p className="mx-auto inline-block rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary">
          HackFront India 2026 · AI & Developer Tools · Neo4j
        </p>
        <h1 className="mx-auto mt-6 max-w-4xl font-display text-5xl font-bold leading-tight tracking-tight sm:text-6xl">
          Beyond Code Search. <span className="text-gradient-cyan">Discover the reason</span> behind every decision.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          CodeWhy connects repository history into a graph and answers “why does this code exist?” with real evidence.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="glow-cyan"><Link to="/connect">Connect a repository <ArrowRight /></Link></Button>
          <Button asChild size="lg" variant="outline"><Link to="/ask">Ask CodeWhy</Link></Button>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-20 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <div key={title} className="glass rounded-2xl p-5">
            <Icon className="h-5 w-5 text-primary" />
            <h3 className="mt-3 font-display font-semibold">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </div>
        ))}
      </section>
      <footer className="border-t border-glass-border py-8 text-center text-sm text-muted-foreground">
        Team <span className="font-semibold text-foreground">HACKYI6D</span> · Jahnavi Reddy & Pavan Sai Reddy
      </footer>
    </div>
  );
}
