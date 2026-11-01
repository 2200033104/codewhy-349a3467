// Server-only GitHub REST access for repository ingestion. Public repos work
// without a token (60 req/hour); setting a GITHUB_TOKEN secret raises the
// limit to 5,000/hour.

const API = "https://api.github.com";

export class GitHubError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function token(): string | undefined {
  return process.env["GITHUB_TOKEN"] || undefined;
}

export async function gh<T>(
  path: string,
  init: { searchParams?: Record<string, string>; raw?: boolean } = {},
): Promise<T> {
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(init.searchParams ?? {})) url.searchParams.set(k, v);
  const headers: Record<string, string> = {
    Accept: init.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
    "User-Agent": "codewhy-graphrag",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const t = token();
  if (t) headers["Authorization"] = `Bearer ${t}`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    let detail = "";
    try {
      const body = (await res.json()) as { message?: string };
      detail = body.message ? `: ${body.message}` : "";
    } catch {
      /* ignore body parse errors */
    }
    if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") {
      throw new GitHubError(`GitHub rate limit reached${detail}. Add a GITHUB_TOKEN secret for 5,000 requests/hour.`, 403);
    }
    if (res.status === 404) {
      throw new GitHubError(`Repository not found or private${detail}`, 404);
    }
    throw new GitHubError(`GitHub request failed [${res.status}]${detail}`, res.status);
  }
  return (await res.json()) as T;
}

export function rateLimitRemaining(): number | null {
  // Read from a prior response header cache? Simplest: fetch /rate_limit.
  return null;
}

export interface GhRepo {
  full_name: string;
  name: string;
  owner: { login: string };
  description: string | null;
  language: string | null;
  stargazers_count: number;
  default_branch: string;
  html_url: string;
}

export interface GhCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } | null };
  author: { login: string } | null;
  files?: Array<{ filename: string; status: string }>;
}

export interface GhPull {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  merged_at: string | null;
  closed_at: string | null;
  created_at: string;
  merge_commit_sha: string | null;
  user: { login: string } | null;
}

export interface GhIssue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  created_at: string;
  state: string;
  user: { login: string } | null;
  pull_request?: unknown;
}

export interface GhTreeItem {
  path: string;
  type: string;
  size?: number;
}

export async function fetchRepo(fullName: string): Promise<GhRepo> {
  return gh<GhRepo>(`/repos/${fullName}`);
}

export async function fetchCommits(fullName: string, max = 60): Promise<GhCommit[]> {
  const per = Math.min(100, max);
  const list = await gh<GhCommit[]>(`/repos/${fullName}/commits`, {
    searchParams: { per_page: String(per) },
  });
  return list.slice(0, max);
}

/** Detailed commit payloads (include the touched file list). Bounded — costs 1 call each. */
export async function fetchCommitDetails(fullName: string, shas: string[], max = 25): Promise<GhCommit[]> {
  const out: GhCommit[] = [];
  for (const sha of shas.slice(0, max)) {
    try {
      out.push(await gh<GhCommit>(`/repos/${fullName}/commits/${sha}`));
    } catch {
      /* skip failures for individual commits */
    }
  }
  return out;
}

export async function fetchPulls(fullName: string, max = 30): Promise<GhPull[]> {
  const list = await gh<GhPull[]>(`/repos/${fullName}/pulls`, {
    searchParams: { state: "all", per_page: String(Math.min(100, max)), sort: "updated", direction: "desc" },
  });
  return list.filter((p) => p.merged_at || p.closed_at).slice(0, max);
}

export async function fetchIssues(fullName: string, max = 25): Promise<GhIssue[]> {
  const list = await gh<GhIssue[]>(`/repos/${fullName}/issues`, {
    searchParams: { state: "all", per_page: String(Math.min(100, max)), sort: "created", direction: "desc" },
  });
  return list.filter((i) => !i.pull_request).slice(0, max);
}

export async function fetchTree(fullName: string, ref: string): Promise<GhTreeItem[]> {
  const data = await gh<{ tree: GhTreeItem[] }>(`/repos/${fullName}/git/trees/${ref}`, {
    searchParams: { recursive: "1" },
  });
  return data.tree.filter((t) => t.type === "blob");
}

export async function fetchFileContent(fullName: string, ref: string, path: string): Promise<string | null> {
  try {
    const res = await gh<unknown>(`/repos/${fullName}/contents/${path}`, {
      searchParams: { ref },
      raw: true,
    });
    return typeof res === "string" ? res : null;
  } catch {
    return null;
  }
}

export async function fetchRateLimit(): Promise<{ remaining: number; limit: number; tokenPresent: boolean }> {
  const data = await gh<{ resources: { core: { remaining: number; limit: number } } }>("/rate_limit");
  return {
    remaining: data.resources.core.remaining,
    limit: data.resources.core.limit,
    tokenPresent: Boolean(token()),
  };
}
