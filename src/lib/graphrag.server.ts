// Server-only GraphRAG retrieval: embed the question, score Neo4j nodes by
// semantic similarity (stored embeddings) + keyword overlap, then expand the
// top candidates through graph relationships to collect evidence.

import type { EvidenceItem, RetrievalResult } from "./graph-types";
import { isEvidenceSufficient } from "./graph-types";
import { retrieveFromSample } from "./sample-data";
import { isNeo4jConfigured, runCypher } from "./neo4j.server";

const GATEWAY = "https://ai.gateway.lovable.dev/v1";

export async function embedTexts(texts: string[], maxBatch = 16): Promise<number[][]> {
  if (!texts.length) return [];
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error("LOVABLE_API_KEY missing on server");
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += maxBatch) {
    const batch = texts.slice(i, i + maxBatch);
    const res = await fetch(`${GATEWAY}/embeddings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "google/gemini-embedding-2", input: batch }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Embedding request failed [${res.status}]: ${body.slice(0, 300)}`);
    }
    const data = (await res.json()) as { data: Array<{ embedding: number[] }> };
    out.push(...data.data.map((d) => d.embedding));
  }
  return out;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const STOP = new Set([
  "the", "a", "an", "is", "are", "was", "were", "why", "how", "what", "when", "did", "do", "does",
  "we", "our", "in", "on", "for", "to", "of", "and", "it", "this", "that", "with", "code",
]);

function keywords(q: string): string[] {
  return q.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
}

interface CandidateRow {
  nodeId: string;
  type: string;
  title: string;
  summary: string;
  url: string | null;
  date: string | null;
  author: string | null;
  embedding: number[] | null;
}

function scoreCandidate(row: CandidateRow, qEmbedding: number[] | null, terms: string[]): number {
  const semantic = qEmbedding && row.embedding ? Math.max(0, cosine(qEmbedding, row.embedding)) : 0;
  const hay = `${row.title} ${row.summary}`.toLowerCase();
  const hits = terms.filter((t) => hay.includes(t)).length;
  const lexical = terms.length ? hits / terms.length : 0;
  return Math.max(semantic, lexical);
}

/** Retrieve evidence for a question against a Neo4j-backed repository. */
export async function retrieveFromNeo4j(fullName: string, question: string): Promise<RetrievalResult> {
  if (!isNeo4jConfigured()) {
    return {
      evidence: [],
      context: "",
      confidence: 0,
      sufficient: false,
      reason: "Neo4j AuraDB is not configured, so no real graph evidence exists yet.",
    };
  }

  const terms = keywords(question);
  let qEmbedding: number[] | null = null;
  try {
    const [e] = await embedTexts([question]);
    qEmbedding = e ?? null;
  } catch {
    // Semantic path unavailable; lexical scoring still works.
  }

  const rows = (await runCypher(
    `MATCH (n:Node {repo: $repo})
     WHERE n.type <> 'Repository'
     RETURN n.nodeId AS nodeId, n.type AS type, n.title AS title, n.summary AS summary,
            n.url AS url, n.date AS date, n.author AS author, n.embedding AS embedding
     LIMIT 500`,
    { repo: fullName },
  )) as unknown as CandidateRow[];

  const scored = rows
    .map((r) => ({ row: r, score: scoreCandidate(r, qEmbedding, terms) }))
    .filter((s) => s.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  if (!scored.length) {
    return {
      evidence: [],
      context: "",
      confidence: 0,
      sufficient: false,
      reason: "No nodes in the knowledge graph relate to this question.",
    };
  }

  const evidence: EvidenceItem[] = [];
  for (const { row, score } of scored) {
    const neighbors = (await runCypher(
      `MATCH (n:Node {nodeId: $id})-[r]-(m:Node)
       RETURN type(r) AS rel, labels(m) AS labels, m.title AS title, m.nodeId AS id
       LIMIT 12`,
      { id: row.nodeId },
    )) as unknown as Array<{ rel: string; labels: string[]; title: string; id: string }>;

    evidence.push({
      id: row.nodeId,
      type: row.type,
      title: row.title,
      detail: row.summary ?? "",
      url: row.url,
      date: row.date,
      contributors: row.author ? [row.author] : [],
      relations: neighbors
        .filter((nb) => !nb.labels.includes("Repository"))
        .map((nb) => `${nb.rel} ${nb.labels[nb.labels.length - 1] ?? "Node"} "${nb.title?.slice(0, 60) ?? nb.id}"`)
        .slice(0, 6),
      confidence: Math.round(score * 100) / 100,
    });
  }

  const confidence = Math.max(...evidence.map((e) => e.confidence ?? 0));
  const sufficient = isEvidenceSufficient({ evidence, confidence });
  return {
    evidence,
    context: evidence
      .map(
        (e) =>
          `- [${e.type}] ${e.title}${e.date ? ` (${e.date.slice(0, 10)})` : ""}${e.url ? ` <${e.url}>` : ""}${e.contributors[0] ? ` by ${e.contributors[0]}` : ""}\n  ${e.detail}\n  related: ${e.relations.join("; ") || "none"}`,
      )
      .join("\n"),
    confidence,
    sufficient,
    reason: sufficient ? undefined : "The knowledge graph does not contain enough related evidence.",
  };
}

export interface RetrieveArgs {
  repoFullName: string;
  isSample: boolean;
  question: string;
}

export async function retrieveEvidence({ repoFullName, isSample, question }: RetrieveArgs): Promise<RetrievalResult> {
  if (isSample) return retrieveFromSample(question);
  return retrieveFromNeo4j(repoFullName, question);
}
