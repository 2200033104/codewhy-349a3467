// Server-only ingestion pipeline: GitHub history -> Neo4j AuraDB knowledge graph.
// Node labels: Repository, File, Function, Commit, PullRequest, Issue, Decision,
// Incident, Developer (all also carry the generic :Node label for batch ops).
// Relationship types: MODIFIED, INTRODUCED, AUTHORED_BY, OPENED_BY, MERGED,
// TOUCHED, RELATED_TO, REFERENCED_BY, SUPERSEDED_BY, CAUSED, DERIVED_FROM,
// DOCUMENTS, PART_OF, DECIDED_BY.

import {
  detectDecisions,
  detectIncidents,
  detectSupersessions,
  extractFunctionNames,
  type HeuristicSource,
} from "./graph-heuristics";
import {
  fetchCommitDetails,
  fetchCommits,
  fetchFileContent,
  fetchIssues,
  fetchPulls,
  fetchRepo,
  fetchTree,
  type GhCommit,
  type GhIssue,
  type GhPull,
  type GhRepo,
  type GhTreeItem,
} from "./github.server";
import { embedTexts } from "./graphrag.server";
import { ensureSchema, runCypher } from "./neo4j.server";
import { getServerSupabase } from "./supabase.server";

const RELATIONSHIP_ALLOWLIST = new Set([
  "MODIFIED", "INTRODUCED", "AUTHORED_BY", "OPENED_BY", "MERGED", "TOUCHED",
  "RELATED_TO", "REFERENCED_BY", "SUPERSEDED_BY", "CAUSED", "DERIVED_FROM",
  "DOCUMENTS", "PART_OF", "DECIDED_BY",
]);

export interface IngestStats {
  commits: number;
  pullRequests: number;
  issues: number;
  files: number;
  functions: number;
  developers: number;
  decisions: number;
  incidents: number;
  supersessions: number;
  relationships: number;
}

export interface IngestOutcome {
  fullName: string;
  stats: IngestStats;
  runId: string;
}

const CODE_EXT = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "rb", "go", "rs", "java", "kt",
  "php", "cs", "cpp", "c", "h", "hpp", "swift", "scala", "sh", "sql", "md",
]);
const SKIP_PATHS = /(^|\/)(node_modules|vendor|dist|build|\.github|target|__pycache__)(\/|$)/i;
const SKIP_FILES = /(lock|\.min\.|\.snap|generated)/i;

function ext(path: string): string {
  const i = path.lastIndexOf(".");
  return i === -1 ? "" : path.slice(i + 1).toLowerCase();
}

function pickFiles(tree: GhTreeItem[]): GhTreeItem[] {
  const code = tree.filter(
    (t) =>
      CODE_EXT.has(ext(t.path)) &&
      !SKIP_PATHS.test(t.path) &&
      !SKIP_FILES.test(t.path) &&
      (t.size ?? 0) < 200_000,
  );
  const md = code.filter((t) => ext(t.path) === "md");
  const src = code.filter((t) => ext(t.path) !== "md");
  // Prefer README/docs first (decision evidence), then source files.
  return [...md.slice(0, 20), ...src.slice(0, 70)];
}

interface NodeRow {
  id: string;
  type: string;
  title: string;
  summary: string;
  url: string | null;
  date: string | null;
  author: string | null;
  extra: Record<string, unknown>;
}

interface EdgeRow {
  source: string;
  target: string;
  type: string;
}

function shaOf(full: string): string {
  return full.replace(/^.*:/, "");
}

export async function ingestRepositoryGraph(
  fullName: string,
  opts: { resume?: boolean } = {},
): Promise<IngestOutcome> {
  const supabase = getServerSupabase();
  // Pipeline stages tracked on the ingestion run so interrupted runs can resume:
  // fetching -> nodes (nodes + edges written) -> embeddings (semantic vectors backfilled).
  let stage: "fetching" | "nodes" | "embeddings" = "fetching";

  // 1. GitHub data
  const repo: GhRepo = await fetchRepo(fullName);
  const branch = repo.default_branch || "main";
  const commits = await fetchCommits(fullName, 60);
  const pulls = await fetchPulls(fullName, 30);
  const issues = await fetchIssues(fullName, 25);
  const tree = await fetchTree(fullName, branch);
  const files = pickFiles(tree);

  // 2. Supabase bookkeeping
  const { data: repoRow, error: repoErr } = await supabase
    .from("repositories")
    .upsert(
      {
        full_name: repo.full_name,
        owner: repo.owner.login,
        name: repo.name,
        description: repo.description,
        language: repo.language,
        stars: repo.stargazers_count,
        default_branch: branch,
        source: "github",
        is_sample: false,
        graph_mode: "ingesting",
      },
      { onConflict: "full_name" },
    )
    .select()
    .single();
  if (repoErr) throw new Error(`Could not save repository: ${repoErr.message}`);

  const { data: runRow, error: runErr } = await supabase
    .from("ingestion_runs")
    .insert({ repository_id: repoRow!.id, status: "running", stage: "fetching" })
    .select()
    .single();
  if (runErr) throw new Error(`Could not start ingestion run: ${runErr.message}`);
  const runId = runRow!.id as string;

  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const interrupted = stage === "embeddings";
    await supabase
      .from("ingestion_runs")
      .update({
        status: interrupted ? "interrupted" : "failed",
        stage,
        error: message,
        finished_at: new Date().toISOString(),
      })
      .eq("id", runId);
    await supabase
      .from("repositories")
      .update({ graph_mode: interrupted ? "interrupted" : "failed" })
      .eq("id", repoRow!.id);
    throw error;
  }
}

/**
 * Backfill missing semantic embeddings for a repository's graph nodes.
 * Used by the embedding stage of ingestion and by resume analysis.
 */
async function embedPendingNodes(repo: string): Promise<number> {
  const pending = (await runCypher(
    `MATCH (n:Node {repo: $repo})
     WHERE n.type <> 'Repository' AND (n.embedding IS NULL OR size(n.embedding) = 0)
     RETURN n.nodeId AS nodeId, n.type AS type, n.title AS title, n.summary AS summary
     LIMIT 400`,
    { repo },
  )) as unknown as Array<{ nodeId: string; type: string; title: string; summary: string }>;
  if (!pending.length) return 0;

  const embeddings = await embedTexts(pending.map((n) => `${n.type}: ${n.title}. ${n.summary ?? ""}`));
  for (let i = 0; i < pending.length; i += 25) {
    const batch = pending.slice(i, i + 25).map((n, j) => ({
      nodeId: n.nodeId,
      embedding: embeddings[i + j] ?? [],
    }));
    await runCypher(
      `UNWIND $rows AS row
       MATCH (n:Node {nodeId: row.nodeId})
       SET n.embedding = row.embedding`,
      { rows: batch },
    );
  }
  return pending.length;
}

  try {
    // 3. Build graph rows
    const nodes: NodeRow[] = [];
    const edges: EdgeRow[] = [];
    const add = (n: NodeRow) => nodes.push(n);
    const link = (type: string, source: string, target: string) => {
      if (source === target) return;
      if (RELATIONSHIP_ALLOWLIST.has(type)) edges.push({ type, source, target });
    };

    add({
      id: `Repository:${repo.full_name}`,
      type: "Repository",
      title: repo.full_name,
      summary: repo.description ?? repo.full_name,
      url: repo.html_url,
      date: null,
      author: repo.owner.login,
      extra: { branch, language: repo.language ?? "", stars: repo.stargazers_count },
    });

    const devCounts = new Map<string, number>();
    const commitRows: NodeRow[] = [];
    for (const c of commits) {
      const login = c.author?.login ?? c.commit.author?.name ?? "unknown";
      devCounts.set(login, (devCounts.get(login) ?? 0) + 1);
      const message = c.commit.message.split("\n")[0];
      commitRows.push({
        id: `Commit:${c.sha}`,
        type: "Commit",
        title: message,
        summary: c.commit.message,
        url: c.html_url,
        date: c.commit.author?.date ?? null,
        author: login,
        extra: { sha: c.sha },
      });
    }

    // Detailed commits give us file-level MODIFIED/INTRODUCED edges.
    const detailed = await fetchCommitDetails(fullName, commitRows.map((c) => shaOf(c.id)), 25);
    const touched = new Map<string, Array<{ path: string; added: boolean }>>();
    for (const d of detailed) {
      touched.set(
        `Commit:${d.sha}`,
        (d.files ?? []).map((f) => ({ path: f.filename, added: f.status === "added" })),
      );
    }

    const devs = Array.from(devCounts.entries());
    for (const [login] of devs) {
      add({
        id: `Developer:${login}`,
        type: "Developer",
        title: login,
        summary: `Contributor ${login} in ${repo.full_name}.`,
        url: `https://github.com/${login}`,
        date: null,
        author: null,
        extra: {},
      });
    }
    for (const c of commitRows) {
      add(c);
      if (devCounts.has(c.author ?? "")) link("AUTHORED_BY", c.id, `Developer:${c.author}`);
      for (const f of touched.get(c.id) ?? []) {
        const fileId = `File:${f.path}`;
        if (nodes.some((n) => n.id === fileId) || files.some((t) => t.path === f.path)) {
          link(f.added ? "INTRODUCED" : "MODIFIED", c.id, fileId);
        }
      }
    }

    for (const f of files) {
      add({
        id: `File:${f.path}`,
        type: "File",
        title: f.path,
        summary: `Source file ${f.path} (${ext(f.path)}) in ${repo.full_name}.`,
        url: `https://github.com/${repo.full_name}/blob/${branch}/${f.path}`,
        date: null,
        author: null,
        extra: { language: ext(f.path) },
      });
    }

    for (const p of pulls) {
      const id = `PullRequest:${p.number}`;
      const login = p.user?.login ?? "unknown";
      add({
        id,
        type: "PullRequest",
        title: `#${p.number} ${p.title}`,
        summary: `${p.title}. ${p.body ?? ""}`.slice(0, 600),
        url: p.html_url,
        date: p.merged_at ?? p.closed_at ?? p.created_at,
        author: login,
        extra: { number: p.number, merged: Boolean(p.merged_at) },
      });
      link("OPENED_BY", id, `Developer:${login}`);
      if (p.merge_commit_sha && commitRows.some((c) => c.id === `Commit:${p.merge_commit_sha}`)) {
        link("MERGED", id, `Commit:${p.merge_commit_sha}`);
      }
    }

    for (const i of issues) {
      const id = `Issue:${i.number}`;
      const login = i.user?.login ?? "unknown";
      add({
        id,
        type: "Issue",
        title: `#${i.number} ${i.title}`,
        summary: `${i.title}. ${i.body ?? ""}`.slice(0, 600),
        url: i.html_url,
        date: i.created_at,
        author: login,
        extra: { number: i.number, state: i.state },
      });
      link("OPENED_BY", id, `Developer:${login}`);
    }

    // Cross references: PR/issue bodies mentioning #N.
    const issueNumbers = new Set(issues.map((i) => i.number));
    for (const p of pulls) {
      const refs = (p.body ?? "").match(/#(\d+)/g) ?? [];
      for (const r of refs) {
        const num = Number(r.slice(1));
        if (issueNumbers.has(num)) link("REFERENCED_BY", `PullRequest:${p.number}`, `Issue:${num}`);
      }
    }

    // Functions from a bounded set of source files (1 API call each).
    const parseTargets = files.filter((f) => ext(f.path) !== "md").slice(0, 15);
    let functionCount = 0;
    for (const f of parseTargets) {
      const content = await fetchFileContent(fullName, branch, f.path);
      if (!content) continue;
      const names = extractFunctionNames(f.path, content, 10);
      for (const name of names) {
        const id = `Function:${name}@${f.path}`;
        if (nodes.some((n) => n.id === id)) continue;
        add({
          id,
          type: "Function",
          title: name,
          summary: `Function/class ${name} defined in ${f.path}.`,
          url: `https://github.com/${repo.full_name}/blob/${branch}/${f.path}`,
          date: null,
          author: null,
          extra: { file: f.path },
        });
        link("PART_OF", id, `File:${f.path}`);
        functionCount += 1;
      }
    }

    // Decisions + incidents from heuristics
    const sources: HeuristicSource[] = [
      ...commitRows.map((c) => ({
        id: shaOf(c.id), kind: "commit" as const, title: c.title, body: c.summary,
        url: c.url, date: c.date, author: c.author,
      })),
      ...pulls.map((p) => ({
        id: String(p.number), kind: "pull" as const, title: p.title, body: p.body ?? "",
        url: p.html_url, date: p.merged_at ?? p.created_at, author: p.user?.login ?? null,
      })),
      ...issues.map((i) => ({
        id: String(i.number), kind: "issue" as const, title: i.title, body: i.body ?? "",
        url: i.html_url, date: i.created_at, author: i.user?.login ?? null,
      })),
    ];
    const decisions = detectDecisions(sources);
    const incidents = detectIncidents(sources);
    const supersessions = detectSupersessions(decisions);

    for (const d of decisions) {
      add({
        id: d.id,
        type: "Decision",
        title: d.title,
        summary: d.description,
        url: d.sources[0]?.url ?? null,
        date: d.sources[0]?.date ?? null,
        author: d.sources[0]?.author ?? null,
        extra: { confidence: d.confidence },
      });
      for (const s of d.sources) {
        link("DERIVED_FROM", d.id, `${s.kind === "commit" ? "Commit" : s.kind === "pull" ? "PullRequest" : "Issue"}:${s.id}`);
      }
      const docFile = files.find(
        (f) => ext(f.path) === "md" && (d.description.includes(f.path) || d.title.toLowerCase().includes(f.path.toLowerCase())),
      );
      if (docFile) link("DOCUMENTS", d.id, `File:${docFile.path}`);
    }
    for (const i of incidents) {
      add({
        id: i.id,
        type: "Incident",
        title: i.title,
        summary: i.description,
        url: i.sources[0]?.url ?? null,
        date: i.sources[0]?.date ?? null,
        author: i.sources[0]?.author ?? null,
        extra: { confidence: i.confidence },
      });
      for (const s of i.sources) {
        link("DERIVED_FROM", i.id, `${s.kind === "commit" ? "Commit" : s.kind === "pull" ? "PullRequest" : "Issue"}:${s.id}`);
      }
    }
    for (const s of supersessions) link("SUPERSEDED_BY", s.fromId, s.toId);

    // 4. Write to Neo4j
    await ensureSchema();
    await runCypher(`MATCH (n:Node {repo: $repo}) DETACH DELETE n`, { repo: repo.full_name });

    add({
      id: "meta",
      type: "_meta",
      title: repo.full_name,
      summary: "",
      url: null,
      date: null,
      author: null,
      extra: {},
    });
    void shaOf;

    // Embed summaries in batches (skip meta + repository).
    const embeddable = nodes.filter((n) => n.type !== "_meta");
    const embeddings = await embedTexts(embeddable.map((n) => `${n.type}: ${n.title}. ${n.summary}`));

    const byType = new Map<string, NodeRow[]>();
    embeddable.forEach((n, idx) => {
      const row = { ...n, embedding: embeddings[idx] ?? [] };
      const list = byType.get(n.type) ?? [];
      list.push(row as unknown as NodeRow);
      byType.set(n.type, list);
    });

    for (const [type, rows] of byType) {
      await runCypher(
        `UNWIND $rows AS row
         MERGE (n:Node:${type} {nodeId: row.id})
         SET n.type = $type,
             n.repo = $repo,
             n.title = row.title,
             n.summary = row.summary,
             n.summaryText = row.title + ' ' + row.summary,
             n.url = row.url,
             n.date = row.date,
             n.author = row.author,
             n.embedding = row.embedding
         WITH n, row
         UNWIND keys(row.extra) AS k
         SET n[k] = row.extra[k]`,
        { rows: JSON.parse(JSON.stringify(rows)), type, repo: repo.full_name },
      );
    }
    await runCypher(
      `MERGE (n:Node:Repository {nodeId: $id})
       SET n.type = 'Repository', n.repo = $repo, n.title = $title, n.summary = $summary,
           n.summaryText = $title + ' ' + $summary, n.url = $url`,
      {
        id: `Repository:${repo.full_name}`,
        repo: repo.full_name,
        title: repo.full_name,
        summary: repo.description ?? repo.full_name,
        url: repo.html_url,
      },
    );

    const edgesByType = new Map<string, EdgeRow[]>();
    for (const e of edges) {
      const list = edgesByType.get(e.type) ?? [];
      list.push(e);
      edgesByType.set(e.type, list);
    }
    for (const [type, rows] of edgesByType) {
      await runCypher(
        `UNWIND $rows AS row
         MATCH (a:Node {nodeId: row.source}), (b:Node {nodeId: row.target})
         MERGE (a)-[:${type}]->(b)`,
        { rows },
      );
    }

    // 6. Embedding stage (resumable): backfill semantic vectors for every node.
    stage = "embeddings";
    await supabase.from("ingestion_runs").update({ stage: "embeddings" }).eq("id", runId);
    await embedPendingNodes(repo.full_name);

    // 7. Counts + finish
    const countRows = await runCypher(
      `MATCH (n:Node {repo: $repo})
       WITH count(n) AS nodeCount
       MATCH ()-[r]->()
       RETURN nodeCount, count(r) AS relCount`,
      { repo: repo.full_name },
    ).catch(() => [] as Array<{ nodeCount: number; relCount: number }>);
    const nodeCount = countRows[0]?.nodeCount ?? nodes.length;
    const relCount = countRows[0]?.relCount ?? edges.length;

    const stats: IngestStats = {
      commits: commitRows.length,
      pullRequests: pulls.length,
      issues: issues.length,
      files: files.length,
      functions: functionCount,
      developers: devs.length,
      decisions: decisions.length,
      incidents: incidents.length,
      supersessions: supersessions.length,
      relationships: relCount,
    };

    await supabase
      .from("ingestion_runs")
      .update({ status: "succeeded", stage: "done", stats, finished_at: new Date().toISOString() })
      .eq("id", runId);
    await supabase
      .from("repositories")
      .update({
        graph_mode: "neo4j",
        node_count: nodeCount,
        relationship_count: relCount,
        last_ingested_at: new Date().toISOString(),
      })
      .eq("id", repoRow!.id);

    return { fullName: repo.full_name, stats, runId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const interrupted = stage === "embeddings";
    await supabase
      .from("ingestion_runs")
      .update({
        status: interrupted ? "interrupted" : "failed",
        stage,
        error: message,
        finished_at: new Date().toISOString(),
      })
      .eq("id", runId);
    await supabase
      .from("repositories")
      .update({ graph_mode: interrupted ? "interrupted" : "failed" })
      .eq("id", repoRow!.id);
    throw error;
  }
}

/**
 * Resume an interrupted ingestion: continue from the recorded stage without
 * re-fetching already-written data. MERGE keeps records duplicate-free.
 */
export async function resumeRepositoryGraph(fullName: string): Promise<IngestOutcome> {
  const supabase = getServerSupabase();
  const { data: repoRow } = await supabase
    .from("repositories")
    .select("*")
    .eq("full_name", fullName)
    .maybeSingle();
  if (!repoRow) {
    throw new Error("Repository not connected yet — start a fresh ingestion first.");
  }

  const { data: lastRun } = await supabase
    .from("ingestion_runs")
    .select("*")
    .eq("repository_id", repoRow.id)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const lastStage = String(lastRun?.["stage"] ?? "");
  const lastStatus = String(lastRun?.["status"] ?? "");
  if (lastStatus === "succeeded") {
    throw new Error("Ingestion already completed for this repository.");
  }

  // Fast path: nodes + edges are already in Neo4j (interrupted during the
  // embedding stage) — finish embeddings and finalize without refetching GitHub.
  if (lastStage === "nodes" || lastStage === "embeddings") {
    await supabase
      .from("ingestion_runs")
      .update({ status: "running", stage: "embeddings", error: null, finished_at: null })
      .eq("id", lastRun!.id);
    await supabase.from("repositories").update({ graph_mode: "ingesting" }).eq("id", repoRow.id);

    try {
      const embedded = await embedPendingNodes(fullName);

      const countRows = (await runCypher(
        `MATCH (n:Node {repo: $repo})
         WITH count(n) AS nodeCount
         MATCH ()-[r]->()
         RETURN nodeCount, count(r) AS relCount`,
        { repo: fullName },
      )) as unknown as Array<{ nodeCount: number; relCount: number }>;

      const stats: IngestStats = {
        commits: 0,
        pullRequests: 0,
        issues: 0,
        files: 0,
        functions: 0,
        developers: 0,
        decisions: 0,
        incidents: 0,
        supersessions: 0,
        relationships: countRows[0]?.relCount ?? 0,
      };

      await supabase
        .from("ingestion_runs")
        .update({
          status: "succeeded",
          stage: "done",
          stats: { ...stats, embeddedOnResume: embedded },
          finished_at: new Date().toISOString(),
        })
        .eq("id", lastRun!.id);
      await supabase
        .from("repositories")
        .update({
          graph_mode: "neo4j",
          node_count: countRows[0]?.nodeCount ?? 0,
          relationship_count: countRows[0]?.relCount ?? 0,
          last_ingested_at: new Date().toISOString(),
        })
        .eq("id", repoRow.id);

      return { fullName, stats, runId: String(lastRun!.id) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await supabase
        .from("ingestion_runs")
        .update({ status: "interrupted", stage: "embeddings", error: message, finished_at: new Date().toISOString() })
        .eq("id", lastRun!.id);
      throw error;
    }
  }

  // Otherwise re-run the full pipeline; MERGE prevents duplicate records.
  return ingestRepositoryGraph(fullName, { resume: true });
}
