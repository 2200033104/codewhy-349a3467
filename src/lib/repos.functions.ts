// Client-callable server functions (createServerFn). Client code imports this
// module; all heavy work lives in *.server.ts helpers.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { isEvidenceSufficient, type EvidenceItem } from "./graph-types";
import { ingestRepositoryGraph, resumeRepositoryGraph, type IngestStats } from "./graph-writes.server";
import {
  getContributors,
  getDecisionTimeline,
  getGraphData,
  getOverview,
  getRecentActivity,
  type ContributorRow,
  type DecisionRow,
  type OverviewStats,
} from "./graph-queries.server";
import { checkNeo4jStatus } from "./neo4j.server";
import { fetchRateLimit, GitHubError } from "./github.server";
import { isSampleRepo } from "./sample-data";
import { getServerSupabase } from "./supabase.server";

export interface RepositoryDTO {
  id: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stars: number;
  source: string;
  isSample: boolean;
  graphMode: string;
  nodeCount: number;
  relationshipCount: number;
  lastIngestedAt: string | null;
}

function toRepoDTO(row: Record<string, unknown>): RepositoryDTO {
  return {
    id: String(row["id"]),
    fullName: String(row["full_name"]),
    description: (row["description"] as string) ?? null,
    language: (row["language"] as string) ?? null,
    stars: Number(row["stars"] ?? 0),
    source: String(row["source"] ?? "github"),
    isSample: Boolean(row["is_sample"]),
    graphMode: String(row["graph_mode"] ?? "pending"),
    nodeCount: Number(row["node_count"] ?? 0),
    relationshipCount: Number(row["relationship_count"] ?? 0),
    lastIngestedAt: (row["last_ingested_at"] as string) ?? null,
  };
}

export const listRepositories = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerSupabase();
  const { data, error } = await supabase
    .from("repositories")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => toRepoDTO(r as unknown as Record<string, unknown>));
});

export const getIntegrationStatus = createServerFn({ method: "GET" }).handler(async () => {
  const neo4j = await checkNeo4jStatus();
  let github: { tokenPresent: boolean; remaining: number; limit: number } | null = null;
  try {
    const rl = await fetchRateLimit();
    github = { tokenPresent: rl.tokenPresent, remaining: rl.remaining, limit: rl.limit };
  } catch {
    github = null;
  }
  return { neo4j, github };
});

async function resolveRepo(repoId: string) {
  const supabase = getServerSupabase();
  const { data } = await supabase.from("repositories").select("*").eq("id", repoId).maybeSingle();
  if (!data) return null;
  return toRepoDTO(data as unknown as Record<string, unknown>);
}

export const getGraphDataForRepo = createServerFn({ method: "POST" })
  .inputValidator((input: { repoId: string }) => z.object({ repoId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const repo = await resolveRepo(data.repoId);
    if (!repo) throw new Error("Repository not found");
    return getGraphData(repo.fullName, repo.isSample);
  });

export const getDashboardData = createServerFn({ method: "POST" })
  .inputValidator((input: { repoId: string }) => z.object({ repoId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const repo = await resolveRepo(data.repoId);
    if (!repo) throw new Error("Repository not found");
    const overview: OverviewStats = await getOverview(repo.fullName, repo.isSample);
    const activity = await getRecentActivity(repo.fullName, repo.isSample);
    const decisions: DecisionRow[] = (await getDecisionTimeline(repo.fullName, repo.isSample)).slice(0, 4);
    return { repo, overview, activity, decisions };
  });

export const getDecisionsForRepo = createServerFn({ method: "POST" })
  .inputValidator((input: { repoId: string }) => z.object({ repoId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const repo = await resolveRepo(data.repoId);
    if (!repo) throw new Error("Repository not found");
    return getDecisionTimeline(repo.fullName, repo.isSample);
  });

export const getContributorsForRepo = createServerFn({ method: "POST" })
  .inputValidator((input: { repoId: string }) => z.object({ repoId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const repo = await resolveRepo(data.repoId);
    if (!repo) throw new Error("Repository not found");
    return getContributors(repo.fullName, repo.isSample);
  });

export interface IngestResponse {
  ok: boolean;
  error?: string;
  code?: string;
  stats?: IngestStats;
  repository?: RepositoryDTO;
  resumed?: boolean;
}

async function runIngest(fullName: string, resume: boolean): Promise<IngestResponse> {
  const supabase = getServerSupabase();
  try {
    const outcome = resume ? await resumeRepositoryGraph(fullName) : await ingestRepositoryGraph(fullName);
    const { data: row } = await supabase
      .from("repositories")
      .select("*")
      .eq("full_name", outcome.fullName)
      .maybeSingle();
    return {
      ok: true,
      resumed: resume,
      stats: outcome.stats,
      repository: row ? toRepoDTO(row as unknown as Record<string, unknown>) : undefined,
    };
  } catch (error) {
    if (error instanceof GitHubError) {
      return { ok: false, code: `GITHUB_${error.status}`, error: error.message };
    }
    const code = (error as { code?: string })?.code;
    if (code === "NEO4J_NOT_CONFIGURED") {
      return {
        ok: false,
        code: "NEO4J_NOT_CONFIGURED",
        error:
          "No Neo4j AuraDB credentials are configured yet. Add NEO4J_URI, NEO4J_USER and NEO4J_PASSWORD as project secrets to build real graphs — see Settings for setup steps.",
      };
    }
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export const ingestRepository = createServerFn({ method: "POST" })
  .inputValidator((input: { fullName: string }) =>
    z.object({ fullName: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "Use owner/repository format") }).parse(input),
  )
  .handler(async ({ data }) => runIngest(data.fullName.trim(), false));

export const resumeRepository = createServerFn({ method: "POST" })
  .inputValidator((input: { fullName: string }) =>
    z.object({ fullName: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "Use owner/repository format") }).parse(input),
  )
  .handler(async ({ data }) => runIngest(data.fullName.trim(), true));

export const getSampleRetrievalCheck = createServerFn({ method: "POST" })
  .inputValidator((input: { repoId: string; question: string }) =>
    z.object({ repoId: z.string().uuid(), question: z.string().min(3) }).parse(input),
  )
  .handler(async ({ data }) => {
    const repo = await resolveRepo(data.repoId);
    if (!repo) throw new Error("Repository not found");
    const { retrieveEvidence } = await import("./graphrag.server");
    const result = await retrieveEvidence({
      repoFullName: repo.fullName,
      isSample: repo.isSample || isSampleRepo(repo.fullName),
      question: data.question,
    });
    return {
      evidence: result.evidence,
      confidence: result.confidence,
      sufficient: isEvidenceSufficient(result),
      reason: result.reason ?? null,
    };
  });

// ---- chat persistence ----

export const createChatSession = createServerFn({ method: "POST" })
  .inputValidator((input: { repoId: string | null }) =>
    z.object({ repoId: z.string().uuid().nullable() }).parse(input),
  )
  .handler(async ({ data }) => {
    const supabase = getServerSupabase();
    const { data: row, error } = await supabase
      .from("chat_sessions")
      .insert({ repository_id: data.repoId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { id: String(row!.id) };
  });

export const listChatSessions = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerSupabase();
  const { data, error } = await supabase
    .from("chat_sessions")
    .select("id, title, repository_id, created_at")
    .order("created_at", { ascending: false })
    .limit(25);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: String(r["id"]),
    title: String(r["title"] ?? "Conversation"),
    repositoryId: (r["repository_id"] as string) ?? null,
    createdAt: String(r["created_at"]),
  }));
});

export const getChatMessages = createServerFn({ method: "POST" })
  .inputValidator((input: { sessionId: string }) => z.object({ sessionId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const supabase = getServerSupabase();
    const { data: rows, error } = await supabase
      .from("chat_messages")
      .select("id, role, content, evidence, created_at")
      .eq("session_id", data.sessionId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r) => ({
      id: String(r["id"]),
      role: String(r["role"]),
      content: String(r["content"]),
      evidence: (r["evidence"] as EvidenceItem[] | null) ?? null,
      createdAt: String(r["created_at"]),
    }));
  });
