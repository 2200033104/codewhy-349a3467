// Pure heuristics that turn raw GitHub history into Decision / Incident /
// Supersession graph data. No server or browser APIs — fully unit-testable.

export interface HeuristicSource {
  id: string; // source id, e.g. commit sha or issue number
  kind: "commit" | "pull" | "issue";
  title: string;
  body?: string;
  url?: string | null;
  date?: string | null;
  author?: string | null;
}

export interface DetectedDecision {
  id: string;
  title: string;
  description: string;
  confidence: number; // 0..1
  sources: HeuristicSource[];
  supersededByText?: string | null; // raw text hinting at what it replaces/supersedes
  replacesText?: string | null;
}

export interface DetectedIncident {
  id: string;
  title: string;
  description: string;
  confidence: number;
  sources: HeuristicSource[];
}

const DECISION_SIGNALS: Array<[RegExp, number]> = [
  [/\badr\b|\bdecision record\b|\bdesign doc\b|\brfc\b/i, 0.35],
  [/\bdecided\b|\bdecision\b|\bwe chose\b|\bwe switched\b|\bchose\b/i, 0.3],
  [/\bmigrat(e|ed|ing|ion)\b/i, 0.25],
  [/\bswitch(ed|ing)? (to|from)\b/i, 0.25],
  [/\breplac(e|ed|ing)\b.*\bwith\b/i, 0.25],
  [/\badopt(ing|ed)?\b/i, 0.15],
  [/\bdeprecat(e|ed|ing)\b/i, 0.2],
  [/\barchitectur(e|al)\b/i, 0.25],
  [/\btrade[- ]?offs?\b/i, 0.2],
  [/\bin favor of\b|\binstead of\b/i, 0.2],
  [/\bconvention\b|\bpolicy\b|\bstandard\b/i, 0.12],
];

const INCIDENT_SIGNALS: Array<[RegExp, number]> = [
  [/\bincident\b|\boutage\b|\bpostmortem\b|\bpost-mortem\b/i, 0.4],
  [/\bhotfix\b|\bhot-fix\b/i, 0.3],
  [/\brollback\b|\brevert(s|ed)?\b/i, 0.25],
  [/\bdowntime\b|\bsev[- ]?1\b|\bp0\b|\bcritical (bug|failure)\b/i, 0.3],
  [/\bfix(es|ed)? (a |the )?(critical|production|prod) /i, 0.2],
];

export function scoreText(text: string, signals: Array<[RegExp, number]>): number {
  const clamped = Math.min(1, signals.reduce((acc, [re, w]) => (re.test(text) ? acc + w : acc), 0));
  return Math.round(clamped * 100) / 100;
}

export function isDecisionLike(source: HeuristicSource): boolean {
  return scoreText(`${source.title}\n${source.body ?? ""}`, DECISION_SIGNALS) >= 0.3;
}

export function isIncidentLike(source: HeuristicSource): boolean {
  return scoreText(`${source.title}\n${source.body ?? ""}`, INCIDENT_SIGNALS) >= 0.3;
}

/** Detect supersession language: "supersedes X", "replaces #12", "deprecates the old flow". */
export function extractSupersession(text: string): { target: string; matched: string } | null {
  const re =
    /\b(supersed?es?|superseding|replaces?|replacing|deprecat(es?|ing)|in favor of|instead of|successor to)\s+(?:the\s+)?([a-z0-9_ .\/#-]{3,80})/i;
  const m = text.match(re);
  if (!m) return null;
  const target = (m[3] ?? "").replace(/["'`]/g, "").trim().replace(/\s+/g, " ");
  if (target.length < 3) return null;
  return { target, matched: m[0] };
}

/** Fuzzy title match used to link a supersession mention to a known Decision. */
export function titleOverlap(a: string, b: string): number {
  const words = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2);
  const wa = new Set(words(a));
  const wb = words(b);
  if (!wa.size || !wb.length) return 0;
  const hits = wb.filter((w) => wa.has(w)).length;
  return hits / Math.max(1, new Set([...wa, ...wb]).size);
}

export function detectDecisions(sources: HeuristicSource[]): DetectedDecision[] {
  const decisions: DetectedDecision[] = [];
  for (const s of sources) {
    if (!isDecisionLike(s)) continue;
    const text = `${s.title}\n${s.body ?? ""}`;
    decisions.push({
      id: `decision:${s.kind}:${s.id}`,
      title: s.title.length > 90 ? `${s.title.slice(0, 87)}…` : s.title,
      description: (s.body ?? s.title).slice(0, 600),
      confidence: scoreText(text, DECISION_SIGNALS),
      sources: [s],
      supersededByText: null,
      replacesText: extractSupersession(text)?.target ?? null,
    });
  }
  return decisions;
}

export function detectIncidents(sources: HeuristicSource[]): DetectedIncident[] {
  const incidents: DetectedIncident[] = [];
  for (const s of sources) {
    if (!isIncidentLike(s)) continue;
    const text = `${s.title}\n${s.body ?? ""}`;
    incidents.push({
      id: `incident:${s.kind}:${s.id}`,
      title: s.title.length > 90 ? `${s.title.slice(0, 87)}…` : s.title,
      description: (s.body ?? s.title).slice(0, 600),
      confidence: scoreText(text, INCIDENT_SIGNALS),
      sources: [s],
    });
  }
  return incidents;
}

/**
 * Link decisions into a SUPERSEDED_BY chain: decision A mentioning "replaces /
 * supersedes X" is linked to decision B when B's title overlaps X enough.
 */
export function detectSupersessions(
  decisions: DetectedDecision[],
): Array<{ fromId: string; toId: string; confidence: number; matched: string }> {
  const out: Array<{ fromId: string; toId: string; confidence: number; matched: string }> = [];
  for (const a of decisions) {
    const mention = extractSupersession(`${a.title}\n${a.description}`);
    if (!mention) continue;
    let best: { toId: string; score: number } | null = null;
    for (const b of decisions) {
      if (b.id === a.id) continue;
      const score = titleOverlap(mention.target, b.title);
      if (score >= 0.18 && (!best || score > best.score)) {
        best = { toId: b.id, score };
      }
    }
    if (best) {
      out.push({
        fromId: a.id,
        toId: best.toId,
        confidence: Math.round(((a.confidence + best.score) / 2) * 100) / 100,
        matched: mention.matched,
      });
    }
  }
  return out;
}

/** Extract function-like declarations from a source file (best effort, cross-language). */
export function extractFunctionNames(
  fileName: string,
  content: string,
  max = 12,
): string[] {
  const names = new Set<string>();
  const patterns: RegExp[] = [
    /(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g,
    /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>/g,
    /def\s+([A-Za-z_][\w]*)\s*\(/g,
    /func\s+([A-Za-z_][\w]*)\s*\(/g,
    /public\s+(?:[\w<>[\]]+\s+)+([A-Za-z_][\w]*)\s*\(/g,
    /class\s+([A-Za-z_$][\w$]*)/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) && names.size < max) names.add(m[1]);
  }
  void fileName;
  return Array.from(names).slice(0, max);
}
