// Server-only Neo4j read queries powering the dashboard, graph view,
// decisions timeline and contributors pages. Sample repos are served from
// the bundled sample dataset instead (always flagged isSample).

import type { GraphDataset, GraphEdge, GraphNode, GraphNodeLabel } from "./graph-types";
import { getSampleGraph } from "./sample-data";
import { isNeo4jConfigured, runCypher } from "./neo4j.server";

const LIMIT = 350;

function sampleDataset(fullName: string): GraphDataset {
  const g = getSampleGraph();
  return { ...g, repoFullName: fullName || g.repoFullName };
}

export async function getGraphData(fullName: string, isSample: boolean): Promise<GraphDataset> {
  if (isSample || !isNeo4jConfigured()) return sampleDataset(fullName);
  const nodeRows = (await runCypher(
    `MATCH (n:Node {repo: $repo})
     RETURN n.nodeId AS id, n.type AS type, n.title AS title, n.summary AS summary,
            n.url AS url, n.date AS date, n.author AS author, n.confidence AS confidence,
            n.sha AS sha, n.number AS number
     LIMIT $limit`,
    { repo: fullName, limit: LIMIT },
  )) as unknown as Array<Record<string, unknown>>;

  const edgeRows = (await runCypher(
    `MATCH (a:Node {repo: $repo})-[r]->(b:Node {repo: $repo})
     RETURN a.nodeId AS source, b.nodeId AS target, type(r) AS type
     LIMIT $limit`,
    { repo: fullName, limit: LIMIT * 3 },
  )) as unknown as Array<Record<string, unknown>>;

  const nodes: GraphNode[] = nodeRows.map((r) => ({
    id: String(r["id"]),
    label: String(r["type"]) as GraphNodeLabel,
    title: String(r["title"] ?? r["id"]),
    summary: (r["summary"] as string) ?? null,
    url: (r["url"] as string) ?? null,
    date: (r["date"] as string) ?? null,
    author: (r["author"] as string) ?? null,
    extra: {
      confidence: (r["confidence"] as number) ?? null,
      sha: (r["sha"] as string) ?? null,
      number: (r["number"] as number) ?? null,
    },
  }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges: GraphEdge[] = edgeRows
    .filter((r) => ids.has(String(r["source"])) && ids.has(String(r["target"])))
    .map((r) => ({
      id: `${r["type"]}:${r["source"]}:${r["target"]}`,
      type: String(r["type"]),
      source: String(r["source"]),
      target: String(r["target"]),
    }));

  return {
    repositoryId: `neo4j:${fullName}`,
    repoFullName: fullName,
    isSample: false,
    generatedAt: new Date().toISOString(),
    nodes,
    edges,
  };
}

export interface OverviewStats {
  nodeCount: number;
  edgeCount: number;
  counts: Partial<Record<GraphNodeLabel, number>>;
  commits: number;
  decisions: number;
  incidents: number;
}

export async function getOverview(fullName: string, isSample: boolean): Promise<OverviewStats> {
  if (isSample || !isNeo4jConfigured()) {
    const g = sampleDataset(fullName);
    const counts: Partial<Record<GraphNodeLabel, number>> = {};
    for (const n of g.nodes) counts[n.label] = (counts[n.label] ?? 0) + 1;
    return {
      nodeCount: g.nodes.length,
      edgeCount: g.edges.length,
      counts,
      commits: counts["Commit"] ?? 0,
      decisions: counts["Decision"] ?? 0,
      incidents: counts["Incident"] ?? 0,
    };
  }
  const rows = (await runCypher(
    `MATCH (n:Node {repo: $repo})
     WITH n.type AS type, count(n) AS c
     RETURN type, sum(c) AS total, collect([type, c]) AS pairs`,
    { repo: fullName },
  )) as unknown as Array<{ pairs: Array<[string, number]>; total: number }>;
  const counts: Partial<Record<GraphNodeLabel, number>> = {};
  for (const row of rows ?? []) {
    for (const [t, c] of row.pairs ?? []) {
      counts[t as GraphNodeLabel] = (counts[t as GraphNodeLabel] ?? 0) + c;
    }
  }
  const relRows = (await runCypher(
    `MATCH (a:Node {repo: $repo})-[r]->(b:Node {repo: $repo}) RETURN count(r) AS relCount`,
    { repo: fullName },
  )) as unknown as Array<{ relCount: number }>;
  const nodeCount = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
  return {
    nodeCount,
    edgeCount: relRows[0]?.relCount ?? 0,
    counts,
    commits: counts["Commit"] ?? 0,
    decisions: counts["Decision"] ?? 0,
    incidents: counts["Incident"] ?? 0,
  };
}

export interface DecisionRow {
  id: string;
  title: string;
  description: string;
  date?: string | null;
  confidence: number;
  url?: string | null;
  author?: string | null;
  supersededBy: { id: string; title: string; confidence: number } | null;
  supersedes: { id: string; title: string } | null;
  derivedFrom: Array<{ type: string; title: string; url?: string | null }>;
}

export async function getDecisionTimeline(fullName: string, isSample: boolean): Promise<DecisionRow[]> {
  if (isSample || !isNeo4jConfigured()) {
    const g = sampleDataset(fullName);
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    return g.nodes
      .filter((n) => n.label === "Decision")
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
      .map((d) => {
        const sup = g.edges.find((e) => e.type === "SUPERSEDED_BY" && e.source === d.id);
        const suped = g.edges.find((e) => e.type === "SUPERSEDED_BY" && e.target === d.id);
        const derived = g.edges
          .filter((e) => e.type === "DERIVED_FROM" && e.source === d.id)
          .map((e) => byId.get(e.target))
          .filter(Boolean) as GraphNode[];
        return {
          id: d.id,
          title: d.title,
          description: d.summary ?? "",
          date: d.date,
          confidence: Number(d.extra?.["confidence"] ?? 0.5),
          url: d.url,
          author: d.author,
          supersededBy: sup
            ? { id: sup.target, title: byId.get(sup.target)?.title ?? sup.target, confidence: 0.7 }
            : null,
          supersedes: suped ? { id: suped.source, title: byId.get(suped.source)?.title ?? suped.source } : null,
          derivedFrom: derived.map((n) => ({ type: n.label, title: n.title, url: n.url })),
        };
      });
  }

  const rows = (await runCypher(
    `MATCH (d:Node:Decision {repo: $repo})
     OPTIONAL MATCH (d)-[:SUPERSEDED_BY]->(newer:Node {repo: $repo})
     OPTIONAL MATCH (older:Node {repo: $repo})-[:SUPERSEDED_BY]->(d)
     OPTIONAL MATCH (d)-[:DERIVED_FROM]->(src:Node {repo: $repo})
     RETURN d.nodeId AS id, d.title AS title, d.summary AS summary, d.date AS date,
            d.confidence AS confidence, d.url AS url, d.author AS author,
            newer.nodeId AS newerId, newer.title AS newerTitle,
            older.nodeId AS olderId, older.title AS olderTitle,
            collect({t: src.type, title: src.title, url: src.url}) AS sources
     ORDER BY coalesce(d.date, '') DESC`,
    { repo: fullName },
  )) as unknown as Array<Record<string, unknown>>;

  return (rows ?? []).map((r) => ({
    id: String(r["id"]),
    title: String(r["title"] ?? ""),
    description: String(r["summary"] ?? ""),
    date: (r["date"] as string) ?? null,
    confidence: Number(r["confidence"] ?? 0.5),
    url: (r["url"] as string) ?? null,
    author: (r["author"] as string) ?? null,
    supersededBy: r["newerId"]
      ? { id: String(r["newerId"]), title: String(r["newerTitle"] ?? ""), confidence: 0.7 }
      : null,
    supersedes: r["olderId"] ? { id: String(r["olderId"]), title: String(r["olderTitle"] ?? "") } : null,
    derivedFrom: ((r["sources"] as Array<{ t: string | null; title: string | null; url: string | null }>) ?? [])
      .filter((s) => s.title)
      .map((s) => ({ type: s.t ?? "Node", title: s.title ?? "", url: s.url })),
  }));
}

export interface ContributorRow {
  login: string;
  commits: number;
  pulls: number;
  issues: number;
  decisions: number;
  url?: string | null;
}

export async function getContributors(fullName: string, isSample: boolean): Promise<ContributorRow[]> {
  if (isSample || !isNeo4jConfigured()) {
    const g = sampleDataset(fullName);
    const map = new Map<string, ContributorRow>();
    const bump = (login: string, key: keyof ContributorRow) => {
      if (login === "unknown" || !login) return;
      const row = map.get(login) ?? { login, commits: 0, pulls: 0, issues: 0, decisions: 0, url: `https://github.com/${login}` };
      (row[key] as number) += 1;
      map.set(login, row);
    };
    for (const n of g.nodes) if (n.label === "Commit") bump(n.author ?? "unknown", "commits");
    for (const n of g.nodes) if (n.label === "PullRequest") bump(n.author ?? "unknown", "pulls");
    for (const n of g.nodes) if (n.label === "Issue") bump(n.author ?? "unknown", "issues");
    for (const n of g.nodes) if (n.label === "Decision") bump(n.author ?? "unknown", "decisions");
    return Array.from(map.values()).sort((a, b) => b.commits - a.commits);
  }

  const rows = (await runCypher(
    `MATCH (d:Node:Developer {repo: $repo})
     OPTIONAL MATCH (c:Node:Commit {repo: $repo})-[:AUTHORED_BY]->(d)
     WITH d, count(c) AS commits
     OPTIONAL MATCH (p:Node:PullRequest {repo: $repo})-[:OPENED_BY]->(d)
     WITH d, commits, count(p) AS pulls
     OPTIONAL MATCH (i:Node:Issue {repo: $repo})-[:OPENED_BY]->(d)
     RETURN d.nodeId AS login, d.url AS url, commits, pulls, count(i) AS issues
     ORDER BY commits DESC`,
    { repo: fullName },
  )) as unknown as Array<Record<string, unknown>>;

  return (rows ?? []).map((r) => ({
    login: String(r["login"] ?? "").replace(/^Developer:/, ""),
    commits: Number(r["commits"] ?? 0),
    pulls: Number(r["pulls"] ?? 0),
    issues: Number(r["issues"] ?? 0),
    decisions: 0,
    url: (r["url"] as string) ?? null,
  }));
}

export interface ActivityRow {
  id: string;
  type: string;
  title: string;
  date?: string | null;
  url?: string | null;
  author?: string | null;
}

export async function getRecentActivity(fullName: string, isSample: boolean, limit = 8): Promise<ActivityRow[]> {
  if (isSample || !isNeo4jConfigured()) {
    const g = sampleDataset(fullName);
    return g.nodes
      .filter((n) => ["Commit", "PullRequest", "Issue", "Incident"].includes(n.label) && n.date)
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
      .slice(0, limit)
      .map((n) => ({ id: n.id, type: n.label, title: n.title, date: n.date, url: n.url, author: n.author }));
  }
  const rows = (await runCypher(
    `MATCH (n:Node {repo: $repo})
     WHERE n.type IN ['Commit','PullRequest','Issue','Incident'] AND n.date IS NOT NULL
     RETURN n.nodeId AS id, n.type AS type, n.title AS title, n.date AS date, n.url AS url, n.author AS author
     ORDER BY n.date DESC LIMIT $limit`,
    { repo: fullName, limit },
  )) as unknown as Array<Record<string, unknown>>;
  return (rows ?? []).map((r) => ({
    id: String(r["id"]),
    type: String(r["type"]),
    title: String(r["title"] ?? ""),
    date: (r["date"] as string) ?? null,
    url: (r["url"] as string) ?? null,
    author: (r["author"] as string) ?? null,
  }));
}
