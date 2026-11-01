// Server-only Neo4j AuraDB access. Never import from client code (*.server.ts
// is excluded from client bundles). Credentials come from server secrets.

import neo4j from "neo4j-driver";
import type { Driver, Session } from "neo4j-driver";

export interface Neo4jConfig {
  uri: string;
  user: string;
  password: string;
}

export function isNeo4jConfigured(): boolean {
  return Boolean(
    process.env["NEO4J_URI"] && process.env["NEO4J_USER"] && process.env["NEO4J_PASSWORD"],
  );
}

function getConfig(): Neo4jConfig {
  const uri = process.env["NEO4J_URI"];
  const user = process.env["NEO4J_USER"];
  const password = process.env["NEO4J_PASSWORD"];
  if (!uri || !user || !password) {
    throw Object.assign(new Error("NEO4J_NOT_CONFIGURED"), { code: "NEO4J_NOT_CONFIGURED" });
  }
  return { uri, user, password };
}

let driver: Driver | null = null;

/** Lazily create (and cache) the AuraDB driver. Config is read per call. */
export function getDriver(): Driver {
  if (driver) return driver;
  const { uri, user, password } = getConfig();
  driver = neo4j.driver(uri, neo4j.auth.basic(user, password), {
    disableTelemetry: true,
    maxConnectionPoolSize: 25,
    connectionAcquisitionTimeout: 20_000,
  });
  return driver;
}

export function recordToPlain(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (typeof v.toNumber === "function") return (v as unknown as { toNumber: () => number }).toNumber();
    if (Array.isArray(v)) return v.map(recordToPlain);
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) out[k] = recordToPlain(val);
    return out;
  }
  return value;
}

export type RecordRow = Record<string, unknown>;

export async function runCypher(
  query: string,
  params: Record<string, unknown> = {},
): Promise<RecordRow[]> {
  const session: Session = getDriver().session({ defaultAccessMode: neo4j.session.WRITE });
  try {
    const result = await session.run(query, params);
    return result.records.map((r) => {
      const row: RecordRow = {};
      for (const key of r.keys) row[key] = recordToPlain(r.get(key));
      return row;
    });
  } finally {
    await session.close();
  }
}

export interface Neo4jStatus {
  configured: boolean;
  connected: boolean;
  error?: string;
  serverInfo?: string;
}

export async function checkNeo4jStatus(): Promise<Neo4jStatus> {
  if (!isNeo4jConfigured()) {
    return { configured: false, connected: false, error: "No AuraDB credentials configured yet." };
  }
  try {
    const rows = await runCypher("RETURN 1 AS ok");
    void rows;
    return { configured: true, connected: true };
  } catch (error) {
    return {
      configured: true,
      connected: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function ensureSchema(): Promise<void> {
  await runCypher(
    `CREATE FULLTEXT INDEX codewhy_summary_idx IF NOT EXISTS
     FOR (n:Summary) ON EACH [n.summaryText]`,
  );
  await runCypher(`CREATE INDEX node_id_idx IF NOT EXISTS FOR (n:Node) ON (n.nodeId)`);
}
