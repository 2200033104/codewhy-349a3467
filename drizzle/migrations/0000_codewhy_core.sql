CREATE TABLE public.repositories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL UNIQUE,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  language TEXT,
  stars INTEGER DEFAULT 0,
  default_branch TEXT DEFAULT 'main',
  source TEXT NOT NULL DEFAULT 'github',
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  graph_mode TEXT NOT NULL DEFAULT 'pending',
  node_count INTEGER DEFAULT 0,
  relationship_count INTEGER DEFAULT 0,
  last_ingested_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.ingestion_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id UUID NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'running',
  stage TEXT,
  stats JSONB DEFAULT '{}'::jsonb,
  error TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE public.chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id UUID REFERENCES public.repositories(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT 'New conversation',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  evidence JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_chat_messages_session ON public.chat_messages(session_id, created_at);
CREATE INDEX idx_ingestion_runs_repo ON public.ingestion_runs(repository_id, started_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.repositories TO anon, authenticated;
GRANT ALL ON public.repositories TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ingestion_runs TO anon, authenticated;
GRANT ALL ON public.ingestion_runs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_sessions TO anon, authenticated;
GRANT ALL ON public.chat_sessions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_messages TO anon, authenticated;
GRANT ALL ON public.chat_messages TO service_role;

ALTER TABLE public.repositories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingestion_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public demo access repositories" ON public.repositories FOR ALL TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "Public demo access ingestion_runs" ON public.ingestion_runs FOR ALL TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "Public demo access chat_sessions" ON public.chat_sessions FOR ALL TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "Public demo access chat_messages" ON public.chat_messages FOR ALL TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);

INSERT INTO public.repositories (full_name, owner, name, description, language, stars, default_branch, source, is_sample, graph_mode)
VALUES (
  'hackfront/sample-orders-service', 'hackfront', 'sample-orders-service',
  'Demo dataset shipped with CodeWhy — a fictional orders service used to explore the knowledge graph before connecting a real repository.',
  'TypeScript', 42, 'main', 'sample', TRUE, 'sample'
);