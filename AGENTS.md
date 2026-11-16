<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture
- Graph data lives in Neo4j AuraDB (src/lib/*.server.ts); Lovable Cloud tables only track repos, ingestion runs and chat. Why: Neo4j is the system of record for the graph.
- Bundled sample dataset (src/lib/sample-data.ts) is served whenever a repo is is_sample; every UI surface must label it. Why: never pass sample data off as real.
- Ingestion stages (fetching → nodes → embeddings) are recorded on ingestion_runs; nodes/edges use MERGE so resume never duplicates. Why: resumable analysis.
