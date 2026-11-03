import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { listRepositories, type RepositoryDTO } from "@/lib/repos.functions";

interface RepoContextValue {
  repos: RepositoryDTO[];
  selected: RepositoryDTO | null;
  setSelectedId: (id: string | null) => void;
  loading: boolean;
  refresh: () => void;
}

const RepoContext = createContext<RepoContextValue | null>(null);

const STORAGE_KEY = "codewhy.selectedRepo";

export function RepoProvider({ children }: { children: ReactNode }) {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => listRepositories(),
  });
  const repos = useMemo(() => data ?? [], [data]);

  const [selectedId, setSelectedIdState] = useState<string | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && repos.some((r) => r.id === stored)) {
      setSelectedIdState(stored);
    } else if (repos.length) {
      setSelectedIdState(repos[0]!.id);
    }
  }, [repos]);

  const setSelectedId = useCallback((id: string | null) => {
    setSelectedIdState(id);
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
  }, []);

  const selected = useMemo(() => repos.find((r) => r.id === selectedId) ?? repos[0] ?? null, [repos, selectedId]);

  return (
    <RepoContext.Provider value={{ repos, selected, setSelectedId, loading: isLoading, refresh: () => void refetch() }}>
      {children}
    </RepoContext.Provider>
  );
}

export function useRepoContext(): RepoContextValue {
  const ctx = useContext(RepoContext);
  if (!ctx) throw new Error("useRepoContext must be used inside RepoProvider");
  return ctx;
}
