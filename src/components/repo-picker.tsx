import { useRepoContext } from "@/components/repo-context";
import { SampleBadge } from "@/components/shared";

export function RepoSelect() {
  const { repos, selected, setSelectedId } = useRepoContext();
  if (!repos.length) return null;
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Repository"
        className="glass rounded-lg px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
        value={selected?.id ?? ""}
        onChange={(e) => setSelectedId(e.target.value)}
      >
        {repos.map((r) => (
          <option key={r.id} value={r.id} className="bg-popover">
            {r.fullName}
          </option>
        ))}
      </select>
      {selected ? <SampleBadge isSample={selected.isSample} /> : null}
    </div>
  );
}
