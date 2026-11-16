import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { forceCenter, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from "d3-force";
import { useRepoContext } from "@/components/repo-context";
import { RepoSelect } from "@/components/repo-picker";
import { GraphModeNote, PageHeader } from "@/components/shared";
import { getGraphDataForRepo } from "@/lib/repos.functions";
import { NODE_LABEL_COLORS, type GraphNode, type GraphNodeLabel } from "@/lib/graph-types";

export const Route = createFileRoute("/_app/graph")({
  head: () => ({
    meta: [
      { title: "Knowledge Graph — CODEWHY" },
      { name: "description", content: "Interactive Neo4j knowledge graph of repository history." },
      { property: "og:title", content: "Knowledge Graph — CODEWHY" },
      { property: "og:description", content: "Interactive Neo4j knowledge graph of repository history." },
    ],
  }),
  component: GraphPage,
});

type SimNode = GraphNode & SimulationNodeDatum;
const W = 900, H = 640;

function GraphPage() {
  const { selected } = useRepoContext();
  const { data, isLoading, error } = useQuery({
    queryKey: ["graph", selected?.id],
    queryFn: () => getGraphDataForRepo({ data: { repoId: selected!.id } }),
    enabled: Boolean(selected),
  });
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<SimNode | null>(null);
  const [layout, setLayout] = useState<{ nodes: SimNode[]; links: Array<{ source: SimNode; target: SimNode; type: string }> } | null>(null);

  const labels = useMemo(() => Array.from(new Set((data?.nodes ?? []).map((n) => n.label))), [data]);

  useEffect(() => {
    if (!data) return;
    const nodes: SimNode[] = data.nodes.filter((n) => !hidden.has(n.label)).map((n) => ({ ...n }));
    const ids = new Set(nodes.map((n) => n.id));
    const links = data.edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e) => ({ source: e.source, target: e.target, type: e.type }));
    const sim = forceSimulation(nodes)
      .force("link", forceLink(links as never).id((d) => (d as SimNode).id).distance(60))
      .force("charge", forceManyBody().strength(-140))
      .force("center", forceCenter(W / 2, H / 2))
      .stop();
    for (let i = 0; i < 260; i++) sim.tick();
    setLayout({ nodes, links: links as never });
  }, [data, hidden]);

  const connected = useMemo(() => {
    if (!active || !layout) return new Set<string>();
    const s = new Set<string>([active.id]);
    for (const l of layout.links) {
      if (l.source.id === active.id) s.add(l.target.id);
      if (l.target.id === active.id) s.add(l.source.id);
    }
    return s;
  }, [active, layout]);

  return (
    <div>
      <PageHeader title="Knowledge graph" subtitle="Click a node to inspect it and highlight its relationships." right={<RepoSelect />} />
      <GraphModeNote repo={selected} />
      {error ? <p className="text-sm text-destructive">{(error as Error).message}</p> : null}
      <div className="my-3 flex flex-wrap gap-2">
        {labels.map((l) => (
          <button key={l} onClick={() => setHidden((h) => { const n = new Set(h); n.has(l) ? n.delete(l) : n.add(l); return n; })}
            className={`flex items-center gap-1.5 rounded-full border border-glass-border px-3 py-1 text-xs ${hidden.has(l) ? "opacity-40" : ""}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: NODE_LABEL_COLORS[l as GraphNodeLabel] }} />{l}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="glass overflow-hidden rounded-2xl">
          {isLoading || !layout ? <p className="p-6 text-sm text-muted-foreground">Building layout…</p> : (
            <svg viewBox={`0 0 ${W} ${H}`} className="h-[640px] w-full">
              {layout.links.map((l, i) => {
                const lit = active && connected.has(l.source.id) && connected.has(l.target.id);
                return <line key={i} x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y}
                  stroke={l.type === "SUPERSEDED_BY" ? "var(--color-graph-incident)" : "var(--color-glass-border)"}
                  strokeWidth={lit ? 1.8 : 0.8} opacity={active && !lit ? 0.15 : 0.8} className={l.type === "SUPERSEDED_BY" ? "edge-dash" : ""} />;
              })}
              {layout.nodes.map((n) => (
                <g key={n.id} transform={`translate(${n.x},${n.y})`} onClick={() => setActive(n)} className="cursor-pointer" opacity={active && !connected.has(n.id) ? 0.25 : 1}>
                  <circle r={n.label === "Repository" ? 11 : n.label === "Decision" ? 8 : 5.5} fill={NODE_LABEL_COLORS[n.label]} stroke={active?.id === n.id ? "var(--color-foreground)" : "none"} strokeWidth={2} />
                  {(n.label === "Decision" || n.label === "Repository" || active?.id === n.id) ? (
                    <text x={10} y={4} fontSize={10} fill="var(--color-muted-foreground)">{n.title.slice(0, 28)}</text>
                  ) : null}
                </g>
              ))}
            </svg>
          )}
        </div>
        <aside className="glass rounded-2xl p-5 text-sm">
          {active ? (
            <>
              <p className="font-mono text-xs" style={{ color: NODE_LABEL_COLORS[active.label] }}>{active.label}</p>
              <h3 className="mt-1 font-display font-semibold">{active.title}</h3>
              {active.date ? <p className="mt-1 text-xs text-muted-foreground">{active.date.slice(0, 10)}{active.author ? ` · ${active.author}` : ""}</p> : null}
              <p className="mt-3 text-muted-foreground">{active.summary}</p>
              {active.url ? <a href={active.url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-primary">Open source ↗</a> : null}
              <p className="mt-4 text-xs text-muted-foreground">{connected.size - 1} connected nodes</p>
            </>
          ) : <p className="text-muted-foreground">{layout?.nodes.length ?? 0} nodes · {layout?.links.length ?? 0} relationships. Select a node.</p>}
        </aside>
      </div>
    </div>
  );
}
