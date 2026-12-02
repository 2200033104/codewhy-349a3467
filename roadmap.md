# CODEWHY — HackFront India 2026 (Team HACKYI6D)

Full-stack GraphRAG engineering assistant. Track: Neo4j. Theme: AI & Developer Tools.

## Tasks
- [x] Enable Lovable Cloud backend
- [x] Install deps: neo4j-driver, ai, @ai-sdk/openai, @ai-sdk/react, d3-force/zoom/drag/selection
- [x] Design system: dark navy + electric cyan, glassmorphism (src/styles.css)
- [x] DB migration: repositories, ingestion_runs, chat_sessions, chat_messages
- [x] Server lib: neo4j.server.ts (AuraDB driver), github.server.ts (REST ingestion), graphrag.server.ts (retrieval + traversal + embeddings)
- [ ] Secrets: NEO4J_URI / NEO4J_USER / NEO4J_PASSWORD (+ optional GITHUB_TOKEN) — add_secret at end with AuraDB setup instructions
- [x] Sample dataset adapter (clearly labeled SAMPLE DATA) used when Neo4j not configured
- [x] Ingestion server fn: commits, PRs, issues, files, decisions, incidents, supersession, embeddings
- [x] Ask CodeWhy: streaming /api/ask route (Responses API) + evidence parts
- [x] Graph visualization (custom SVG force graph, ClientOnly)
- [x] Pages: / landing, /dashboard, /connect, /ask, /graph, /decisions, /contributors, /settings
- [x] App shell layout (_app pathless layout) + root head metadata per route
- [x] Tests for core rules (refusal on insufficient evidence, sample labeling)
- [ ] Verify end-to-end with real public GitHub repo ingestion (real Neo4j only possible once AuraDB credentials are added — blocker: user must create AuraDB instance and add secrets)
- [x] Resume Analysis button (resumes interrupted ingestion, MERGE avoids duplicates)
- [x] Tighten only the four selected public database access rules; preserve read-only sample browsing
- [ ] Check overall website readiness after the access-rule changes and report remaining blockers
- [ ] Check current publish readiness and report; do not publish without a direct request
