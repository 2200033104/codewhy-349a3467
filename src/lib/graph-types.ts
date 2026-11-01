// Shared graph + evidence types. Client-safe: imported by routes, components,
// server modules and tests alike. No browser or server-only APIs here.

export type GraphNodeLabel =
  | "Repository"
  | "File"
  | "Function"
  | "Commit"
  | "PullRequest"
  | "Issue"
  | "Decision"
  | "Incident"
  | "Developer";

export interface GraphNode {
  id: string; // unique across the graph, e.g. "Commit:abc123"
  label: GraphNodeLabel;
  title: string;
  summary?: string | null;
  url?: string | null;
  date?: string | null; // ISO
  author?: string | null;
  extra?: Record<string, string | number | boolean | null>;
}

export interface GraphEdge {
  id: string;
  type: string; // MODIFIED, INTRODUCED, AUTHORED_BY, RELATED_TO, SUPERSEDED_BY, ...
  source: string; // node id
  target: string; // node id
}

export interface GraphDataset {
  repositoryId: string;
  repoFullName: string;
  isSample: boolean;
  generatedAt: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface EvidenceItem {
  id: string;
  type: GraphNodeLabel | string;
  title: string;
  detail: string;
  url?: string | null;
  date?: string | null;
  contributors: string[];
  relations: string[]; // e.g. "SUPERSEDED_BY Decision:... (confidence 0.86)"
  confidence?: number; // retrieval similarity, 0..1
  sample?: boolean;
}

export interface RetrievalResult {
  evidence: EvidenceItem[];
  context: string;
  confidence: number; // 0..1 overall
  sufficient: boolean;
  reason?: string; // why insufficient (for refusals)
}

/** Refusal threshold: below this top-candidate similarity the assistant must refuse. */
export const EVIDENCE_THRESHOLD = 0.3;

/** A retrieval is sufficient only when enough high-confidence evidence exists. */
export function isEvidenceSufficient(result: {
  evidence: EvidenceItem[];
  confidence: number;
}): boolean {
  if (!result.evidence.length) return false;
  if (result.confidence < EVIDENCE_THRESHOLD) return false;
  return result.evidence.length >= 2 || result.confidence >= EVIDENCE_THRESHOLD + 0.2;
}

export const NODE_LABEL_COLORS: Record<GraphNodeLabel, string> = {
  Repository: "var(--color-graph-repo)",
  File: "var(--color-graph-file)",
  Function: "var(--color-graph-function)",
  Commit: "var(--color-graph-commit)",
  PullRequest: "var(--color-graph-pr)",
  Issue: "var(--color-graph-issue)",
  Decision: "var(--color-graph-decision)",
  Incident: "var(--color-graph-incident)",
  Developer: "var(--color-graph-developer)",
};

export const RELATIONSHIP_TYPES = [
  "MODIFIED",
  "INTRODUCED",
  "AUTHORED_BY",
  "OPENED_BY",
  "DECIDED_BY",
  "RELATED_TO",
  "REFERENCED_BY",
  "SUPERSEDED_BY",
  "CAUSED",
  "DERIVED_FROM",
  "DOCUMENTS",
  "PART_OF",
  "MERGED",
  "TOUCHED",
] as const;
