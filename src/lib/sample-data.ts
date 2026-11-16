// Sample dataset used ONLY when no real Neo4j graph exists for a repository.
// Every surface that renders this data must label it clearly as SAMPLE DATA.
// Deterministic — no randomness, built lazily on first use.

import type { EvidenceItem, GraphDataset, GraphEdge, GraphNode, RetrievalResult } from "./graph-types";
import { isEvidenceSufficient } from "./graph-types";

const REPO = "hackfront/sample-orders-service";
const REPO_ID = "sample:sample-orders-service";
const SAMPLE_URL = (path: string) => `https://github.com/${REPO}/${path}`;

let cached: GraphDataset | null = null;

function node(n: Omit<GraphNode, "extra"> & { extra?: GraphNode["extra"] }): GraphNode {
  return n;
}

function build(): GraphDataset {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const push = (n: GraphNode) => nodes.push(n);
  const edge = (id: string, type: string, source: string, target: string) =>
    edges.push({ id: `${type}:${id}`, type, source, target });

  push(
    node({
      id: "Repository:sample",
      label: "Repository",
      title: REPO,
      summary:
        "Demo dataset shipped with CodeWhy: a fictional TypeScript orders service with caching, webhooks and billing.",
      url: SAMPLE_URL(""),
      date: "2026-03-02",
    }),
  );

  const devs: Array<[string, string, number]> = [
    ["jahnavi-reddy", "Jahnavi Reddy", 6],
    ["pavan-sai-reddy", "Pavan Sai Reddy", 5],
    ["mira-kapoor", "Mira Kapoor (demo teammate)", 1],
  ];
  for (const [login, name, commits] of devs) {
    push(
      node({
        id: `Developer:${login}`,
        label: "Developer",
        title: name,
        summary: `${name} — ${commits} commits in the sample history.`,
        url: SAMPLE_URL(`commits?author=${login}`),
      }),
    );
  }

  const files: Array<[string, string, string]> = [
    ["src/orders/service.ts", "Order creation and lifecycle logic", "TypeScript"],
    ["src/cache/redis.ts", "Original Redis-backed order cache", "TypeScript"],
    ["src/cache/valkey.ts", "Valkey-backed order cache (replaced Redis)", "TypeScript"],
    ["src/webhooks/router.ts", "Outbound webhook routing for order events", "TypeScript"],
    ["src/billing/invoice.ts", "Invoice totals, denormalized at write time", "TypeScript"],
    ["docs/adr/0003-adopt-valkey.md", "ADR: adopt Valkey over Redis for the order cache", "Markdown"],
  ];
  for (const [path, summary, lang] of files) {
    push(
      node({
        id: `File:${path}`,
        label: "File",
        title: path,
        summary,
        url: SAMPLE_URL(`blob/main/${path}`),
        extra: { language: lang },
      }),
    );
  }

  const functions: Array<[string, string, string, string]> = [
    ["createOrder", "Creates an order, persists it and emits events", "src/orders/service.ts", "jahnavi-reddy"],
    ["applyCache", "Reads/writes the order cache through the active cache adapter", "src/cache/valkey.ts", "pavan-sai-reddy"],
    ["invalidateCache", "Bulk invalidation after order state changes", "src/cache/redis.ts", "pavan-sai-reddy"],
    ["routeWebhook", "Signs and delivers order events to merchant endpoints", "src/webhooks/router.ts", "jahnavi-reddy"],
    ["computeInvoice", "Computes invoice totals from denormalized line items", "src/billing/invoice.ts", "mira-kapoor"],
  ];
  for (const [name, summary, file, author] of functions) {
    push(
      node({
        id: `Function:${name}`,
        label: "Function",
        title: name,
        summary,
        url: SAMPLE_URL(`blob/main/${file}`),
        extra: { file, author },
      }),
    );
    edge(name, "PART_OF", `Function:${name}`, `File:${file}`);
  }

  // Commits (chronological)
  const commits: Array<[string, string, string, string, string, string | null]> = [
    ["a1f9c2d", "2026-03-04", "feat: add order service with createOrder flow", "jahnavi-reddy", "src/orders/service.ts", null],
    ["b7e4410", "2026-03-18", "decision: use Redis for order-level caching", "pavan-sai-reddy", "src/cache/redis.ts", "First cache decision"],
    ["c93d8e1", "2026-04-02", "feat: add invalidateCache bulk invalidation", "pavan-sai-reddy", "src/cache/redis.ts", null],
    ["d2a6b7f", "2026-04-21", "feat: outbound webhooks for order events", "jahnavi-reddy", "src/webhooks/router.ts", null],
    ["e5510ac", "2026-05-09", "fix: webhook retries signed twice", "jahnavi-reddy", "src/webhooks/router.ts", null],
    ["f8c3d29", "2026-05-27", "perf: denormalize invoice totals at write time", "mira-kapoor", "src/billing/invoice.ts", "Chose write-time totals over read-time joins"],
    ["1d7e88b", "2026-06-11", "hotfix: revert webhook batching after order API outage", "jahnavi-reddy", "src/webhooks/router.ts", "Incident response"],
    ["2b9f401", "2026-06-30", "docs: postmortem for June outage", "jahnavi-reddy", "src/webhooks/router.ts", null],
    ["3c1a774", "2026-07-19", "chore: pin cache client dependencies", "pavan-sai-reddy", "src/cache/redis.ts", null],
    ["4e8d2c5", "2026-08-08", "decision: adopt Valkey over Redis, supersedes Redis cache decision", "pavan-sai-reddy", "src/cache/valkey.ts", "License and multi-tenant eviction trade-offs"],
    ["5f6b933", "2026-08-25", "feat: introduce valkey cache adapter", "pavan-sai-reddy", "src/cache/valkey.ts", null],
    ["6a4c1de", "2026-09-16", "refactor: route cache reads through applyCache", "jahnavi-reddy", "src/cache/valkey.ts", null],
  ];
  for (const [sha, date, message, author, file, note] of commits) {
    push(
      node({
        id: `Commit:${sha}`,
        label: "Commit",
        title: message,
        summary: `${message}${note ? ` — ${note}` : ""}`,
        url: SAMPLE_URL(`commit/${sha}`),
        date,
        author,
        extra: { sha },
      }),
    );
    edge(sha, "AUTHORED_BY", `Commit:${sha}`, `Developer:${author}`);
    edge(sha, sha.startsWith("5f") || sha.startsWith("b7") ? "INTRODUCED" : "MODIFIED", `Commit:${sha}`, `File:${file}`);
  }

  // Pull requests
  const prs: Array<[number, string, string, string, string, string]> = [
    [18, "2026-03-16", "Add order-level caching (Redis)", "pavan-sai-reddy", "a1f9c2d", "src/cache/redis.ts"],
    [33, "2026-04-19", "Outbound webhook router", "jahnavi-reddy", "d2a6b7f", "src/webhooks/router.ts"],
    [41, "2026-08-22", "Migrate cache to Valkey (replaces Redis)", "pavan-sai-reddy", "4e8d2c5", "src/cache/valkey.ts"],
    [47, "2026-06-12", "Hotfix: revert webhook batching", "jahnavi-reddy", "1d7e88b", "src/webhooks/router.ts"],
  ];
  for (const [num, date, title, author, mergeSha, file] of prs) {
    push(
      node({
        id: `PullRequest:${num}`,
        label: "PullRequest",
        title: `#${num} ${title}`,
        summary: title,
        url: SAMPLE_URL(`pull/${num}`),
        date,
        author,
      }),
    );
    edge(`pr${num}`, "OPENED_BY", `PullRequest:${num}`, `Developer:${author}`);
    edge(`prm${num}`, "MERGED", `PullRequest:${num}`, `Commit:${mergeSha}`);
    edge(`prt${num}`, "TOUCHED", `PullRequest:${num}`, `File:${file}`);
  }

  // Issues
  const issues: Array<[number, string, string, string, string | null, string | null]> = [
    [29, "2026-03-10", "Order list endpoint slow under load — consider caching", "mira-kapoor", "18", null],
    [36, "2026-06-12", "Incident: order API outage June 11 (postmortem)", "jahnavi-reddy", "47", "1d7e88b"],
    [52, "2026-09-01", "Follow-up: delete legacy Redis adapter", "pavan-sai-reddy", "41", null],
    [55, "2026-10-02", "Docs: ADR template for future decisions", "jahnavi-reddy", null, null],
  ];
  for (const [num, date, title, author, relatedPr, causedBy] of issues) {
    push(
      node({
        id: `Issue:${num}`,
        label: "Issue",
        title: `#${num} ${title}`,
        summary: title,
        url: SAMPLE_URL(`issues/${num}`),
        date,
        author,
      }),
    );
    edge(`is${num}`, "OPENED_BY", `Issue:${num}`, `Developer:${author}`);
    if (relatedPr) edge(`rel${num}`, "RELATED_TO", `PullRequest:${relatedPr}`, `Issue:${num}`);
    if (causedBy) edge(`cau${num}`, "CAUSED", `Issue:${num}`, `Commit:${causedBy}`);
  }

  // Decisions
  const decisions: Array<[string, string, string, number, string, string, string | null, string | null]> = [
    [
      "D2",
      "Use Redis for order-level caching",
      "Chosen March 2026 to speed up the slow order list endpoint. Redis was already familiar to the team and offered sub-millisecond reads for hot orders.",
      0.72,
      "b7e4410",
      "docs/adr/0003-adopt-valkey.md",
      null,
      "2026-03-18",
    ],
    [
      "D1",
      "Adopt Valkey over Redis for the order cache",
      "August 2026: switched the cache layer to Valkey after the BSD license change and to use multi-tenant eviction policies. Supersedes the earlier Redis decision; the legacy adapter stays until issue #52 cleanup lands.",
      0.94,
      "4e8d2c5",
      "docs/adr/0003-adopt-valkey.md",
      "D2",
      "2026-08-08",
    ],
    [
      "D3",
      "Replace polling with outbound webhooks",
      "April 2026: merchants now receive signed order events instead of polling. Chosen to cut load on the order list endpoint.",
      0.88,
      "d2a6b7f",
      "src/webhooks/router.ts",
      null,
      "2026-04-21",
    ],
    [
      "D4",
      "Denormalize invoice totals at write time",
      "May 2026: totals computed once at write time instead of read-time joins, trading write amplification for simpler reads.",
      0.81,
      "f8c3d29",
      "src/billing/invoice.ts",
      null,
      "2026-05-27",
    ],
  ];
  for (const [key, title, description, confidence, sha, docFile, supersedes, date] of decisions) {
    push(
      node({
        id: `Decision:${key}`,
        label: "Decision",
        title,
        summary: description,
        url: SAMPLE_URL(`commit/${sha}`),
        date,
        extra: { confidence },
      }),
    );
    edge(`dd${key}`, "DERIVED_FROM", `Decision:${key}`, `Commit:${sha}`);
    edge(`doc${key}`, "DOCUMENTS", `Decision:${key}`, `File:${docFile}`);
    if (supersedes) edge(`sup${key}`, "SUPERSEDED_BY", `Decision:${key}`, `Decision:${supersedes}`);
  }

  // Incidents
  push(
    node({
      id: "Incident:I1",
      label: "Incident",
      title: "Order API outage — June 11",
      summary:
        "Webhook batching queued merchant deliveries behind a stalled worker and order creation timed out for 34 minutes. Fixed by reverting batching in commit 1d7e88b; postmortem filed as issue #36.",
      url: SAMPLE_URL("issues/36"),
      date: "2026-06-11",
      author: "jahnavi-reddy",
      extra: { confidence: 0.9 },
    }),
  );
  edge("i1c", "CAUSED", "Incident:I1", "Commit:1d7e88b");
  edge("i1d", "DERIVED_FROM", "Incident:I1", "Issue:36");
  push(
    node({
      id: "Incident:I2",
      label: "Incident",
      title: "Cache stampede after Redis restart",
      summary:
        "A Redis restart in April triggered a thundering herd of cache misses; mitigated by request coalescing inside invalidateCache/applyCache.",
      url: SAMPLE_URL("issues/29"),
      date: "2026-04-08",
      author: "pavan-sai-reddy",
      extra: { confidence: 0.74 },
    }),
  );
  edge("i2d", "DERIVED_FROM", "Incident:I2", "Issue:29");

  return {
    repositoryId: REPO_ID,
    repoFullName: REPO,
    isSample: true,
    generatedAt: new Date(2026, 9, 1).toISOString(),
    nodes,
    edges,
  };
}

export function isSampleRepo(fullName: string | null | undefined): boolean {
  return (fullName ?? "").toLowerCase() === REPO;
}

export function getSampleGraph(): GraphDataset {
  cached ??= build();
  return cached;
}

const STOPWORDS = new Set([
  "the", "a", "an", "is", "are", "was", "were", "why", "how", "what", "when", "did", "do", "does",
  "we", "our", "in", "on", "for", "to", "of", "and", "it", "this", "that", "with", "code", "code",
]);

function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

export function retrieveFromSample(question: string): RetrievalResult {
  const g = getSampleGraph();
  const terms = tokenize(question);
  const scored = g.nodes
    .filter((n) => n.label !== "Repository")
    .map((n) => {
      const hay = `${n.title} ${n.summary ?? ""}`.toLowerCase();
      let hits = 0;
      for (const t of terms) if (hay.includes(t)) hits += 1;
      let score = terms.length ? hits / terms.length : 0;
      if (n.label === "Decision" || n.label === "Incident") score = Math.min(1, score + 0.15);
      return { node: n, score: Math.round(score * 100) / 100 };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const evidence: EvidenceItem[] = scored.map(({ node: n, score }) => {
    const relations = g.edges
      .filter((e) => e.source === n.id || e.target === n.id)
      .map((e) => {
        const other = byId.get(e.source === n.id ? e.target : e.source);
        return `${e.type} ${other?.label ?? "?"} "${(other?.title ?? "").slice(0, 60)}"`;
      })
      .slice(0, 6);
    return {
      id: n.id,
      type: n.label,
      title: n.title,
      detail: n.summary ?? "",
      url: n.url,
      date: n.date,
      contributors: n.author ? [n.author] : [],
      relations,
      confidence: score,
      sample: true,
    };
  });

  const confidence = evidence[0]?.confidence ?? 0;
  const sufficient = isEvidenceSufficient({ evidence, confidence });
  return {
    evidence,
    context: evidence
      .map((e) => `- [${e.type}] ${e.title}${e.date ? ` (${e.date.slice(0, 10)})` : ""}: ${e.detail}`)
      .join("\n"),
    confidence,
    sufficient,
    reason: sufficient ? undefined : "The sample history does not mention this topic.",
  };
}
