# CODEWHY — HackFront India 2026 (Team HACKYI6D)

Full-stack GraphRAG engineering assistant. Track: Neo4j. Theme: AI & Developer Tools.

## Tasks
- [x] Enable Lovable Cloud backend
- [ ] Install deps: neo4j-driver, ai, @ai-sdk/openai, @ai-sdk/react, d3-force/zoom/drag/selection
- [ ] Design system: dark navy + electric cyan, glassmorphism (src/styles.css)
- [ ] DB migration: repositories, ingestion_runs, chat_sessions, chat_messages
- [ ] Server lib: neo4j.server.ts (AuraDB driver), github.server.ts (REST ingestion), graphrag.server.ts (retrieval + traversal + embeddings)
- [ ] Secrets: NEO4J_URI / NEO4J_USER / NEO4J_PASSWORD (+ optional GITHUB_TOKEN) — add_secret at end with AuraDB setup instructions
- [ ] Sample dataset adapter (clearly labeled SAMPLE DATA) used when Neo4j not configured
- [ ] Ingestion server fn: commits, PRs, issues, files, decisions, incidents, supersession, embeddings
- [ ] Ask CodeWhy: streaming /api/ask route (Responses API) + evidence parts
- [ ] Graph visualization (custom SVG force graph, ClientOnly)
- [ ] Pages: / landing, /dashboard, /connect, /ask, /graph, /decisions, /contributors, /settings
- [ ] App shell layout (_app pathless layout) + root head metadata per route
- [ ] Tests for core rules (refusal on insufficient evidence, sample labeling)
- [ ] Verify end-to-end with real public GitHub repo ingestion (real Neo4j only possible once AuraDB credentials are added — blocker: user must create AuraDB instance and add secrets)
