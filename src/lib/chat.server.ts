// Server-only handler for the Ask CodeWhy streaming endpoint.
// GraphRAG retrieval -> evidence-backed streamed answer via Lovable AI Gateway
// (OpenAI Responses). Refuses to answer when graph evidence is insufficient.

import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,

  type UIMessage,
} from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import type { EvidenceItem } from "./graph-types";
import { retrieveEvidence } from "./graphrag.server";
import { isSampleRepo } from "./sample-data";
import { getServerSupabase } from "./supabase.server";
import {
  createLovableAiGatewayRunIdFetch,
  getLovableAiGatewayRunId,
  withLovableAiGatewayRunIdHeader,
} from "./gateway-runid";

const GATEWAY = "https://ai.gateway.lovable.dev/v1";
const MODEL = "openai/gpt-6-astra";

const SYSTEM_PROMPT = `You are CodeWhy, a GraphRAG engineering assistant. You explain WHY code exists in its current form by reasoning over an engineering knowledge graph built from a GitHub repository's commits, pull requests, issues, files, decisions, incidents and developers.

You will receive EVIDENCE retrieved from the knowledge graph. Rules:
1. Ground every claim in the provided evidence. Cite specific evidence inline using its bracket label, e.g. [Decision] or [Commit a1f9c2d], plus dates and contributor handles when available.
2. Structure answers as: a one-paragraph direct answer, then "What the graph shows" with the supporting chain of events (decisions, commits, PRs, issues, incidents, supersession), then "Confidence" with one sentence.
3. If the evidence is insufficient, unrelated, or contradictory, say plainly that you cannot answer from the repository evidence and explain what evidence would be needed. NEVER invent commit IDs, dates, contributors or rationale.
4. When evidence shows a decision was superseded (SUPERSEDED_BY), always mention what replaced it and why.
5. Use concise markdown. Bold the key rationale phrases. Keep answers under 350 words unless asked otherwise.`;

interface AskBody {
  id?: string;
  messages?: UIMessage[];
  repositoryId?: string | null;
}

function textOfMessage(m: UIMessage): string {
  return m.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .trim();
}

async function ensureSession(id: string, repositoryId: string | null) {
  const supabase = getServerSupabase();
  const { data } = await supabase.from("chat_sessions").select("id").eq("id", id).maybeSingle();
  if (!data) {
    await supabase.from("chat_sessions").insert({ id, repository_id: repositoryId });
  }
}

async function persistMessage(
  sessionId: string,
  role: "user" | "assistant",
  content: string,
  evidence: EvidenceItem[],
) {
  const supabase = getServerSupabase();
  await supabase.from("chat_messages").insert({ session_id: sessionId, role, content, evidence: JSON.parse(JSON.stringify(evidence)) });
}

function refusalText(reason?: string): string {
  return (
    `**I can't answer this from the repository evidence.**\n\n` +
    (reason
      ? `${reason}. `
      : "") +
    `Rather than inventing history, here is what would make this answerable: connect the repository so its commits, pull requests and issues are in the knowledge graph, then ask about a decision, change or incident that its history actually contains. You can also try one of the suggested questions on the Ask CodeWhy page.`
  );
}

export async function handleAsk(request: Request): Promise<Response> {
  let body: AskBody;
  try {
    body = (await request.json()) as AskBody;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body" }), { status: 400 });
  }

  const messages = body.messages ?? [];
  const sessionId = body.id;
  const repositoryId = body.repositoryId ?? null;
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const question = lastUser ? textOfMessage(lastUser) : "";
  if (!question || !sessionId) {
    return new Response(JSON.stringify({ error: "Missing question or conversation id" }), { status: 400 });
  }

  await ensureSession(sessionId, repositoryId);

  // Resolve which repository's graph to retrieve from.
  const supabase = getServerSupabase();
  let repoFullName = "";
  let isSample = true;
  if (repositoryId) {
    const { data: repo } = await supabase
      .from("repositories")
      .select("full_name, is_sample")
      .eq("id", repositoryId)
      .maybeSingle();
    if (repo) {
      repoFullName = String(repo["full_name"] ?? "");
      isSample = Boolean(repo["is_sample"]) || isSampleRepo(repoFullName);
    }
  }

  let evidence: EvidenceItem[] = [];
  let sufficient = false;
  let context = "";
  try {
    const result = await retrieveEvidence({ repoFullName, isSample, question });
    evidence = result.evidence;
    sufficient = result.sufficient;
    context = result.context;
  } catch (error) {
    console.error("GraphRAG retrieval failed:", error);
  }

  if (lastUser) {
    await persistMessage(sessionId, "user", question, evidence);
  }

  const persistAssistant = async (content: string) => {
    await persistMessage(sessionId, "assistant", content, evidence);
  };

  if (!sufficient) {
    const text = refusalText(
      evidence.length
        ? "Only weakly related nodes were found in the knowledge graph"
        : undefined,
    );
    await persistAssistant(text);
    const stream = createUIMessageStream<UIMessage>({
      originalMessages: messages,
      execute: async ({ writer }) => {
        writer.write({ type: "start", messageId: crypto.randomUUID() });
        writer.write({ type: "text-start", id: "refusal" });
        writer.write({ type: "text-delta", id: "refusal", delta: text });
        writer.write({ type: "text-end", id: "refusal" });
        writer.write({ type: "finish" });
      },
    });
    return createUIMessageStreamResponse({ stream });
  }

  const runIdFetch = createLovableAiGatewayRunIdFetch(getLovableAiGatewayRunId(request));
  const provider = createOpenAI({
    baseURL: `${GATEWAY.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1`,
    apiKey: process.env["LOVABLE_API_KEY"] ?? "",
    headers: {
      "Lovable-API-Key": process.env["LOVABLE_API_KEY"] ?? "",
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
    fetch: runIdFetch.fetch,
  });

  const history = await convertToModelMessages(messages);
  const evidenceBlock =
    `KNOWLEDGE GRAPH EVIDENCE for "${question}" (repository ${repoFullName || "unknown"}):\n` +
    (isSample ? "NOTE: this repository is a bundled SAMPLE dataset, clearly say so if relevant.\n" : "") +
    context;

  const result = streamText({
    model: provider.responses(MODEL),
    system: SYSTEM_PROMPT,
    messages: [...history, { role: "user", content: evidenceBlock }],
    abortSignal: request.signal,
    providerOptions: {
      openai: {
        store: false,
        forceReasoning: true,
        reasoningEffort: "medium",
        reasoningSummary: "auto",
        include: ["reasoning.encrypted_content"],
      },
    },
  });

  const response = result.toUIMessageStreamResponse({
    originalMessages: messages,
    sendReasoning: true,
    onFinish: async ({ messages: finished }) => {
      try {
        const last = [...finished].reverse().find((m) => m.role === "assistant");
        const text = last ? textOfMessage(last) : "";
        if (text) await persistAssistant(text);
      } catch (error) {
        console.error("Failed to persist assistant message:", error);
      }
    },
  });

  return withLovableAiGatewayRunIdHeader(response, runIdFetch);
}
