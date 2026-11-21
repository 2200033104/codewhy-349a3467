DROP POLICY IF EXISTS "Public demo access repositories" ON public.repositories;
DROP POLICY IF EXISTS "Public demo access ingestion_runs" ON public.ingestion_runs;
DROP POLICY IF EXISTS "Public demo access chat_sessions" ON public.chat_sessions;
DROP POLICY IF EXISTS "Public demo access chat_messages" ON public.chat_messages;

REVOKE ALL PRIVILEGES ON TABLE public.repositories FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.ingestion_runs FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.chat_sessions FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.chat_messages FROM anon, authenticated;

GRANT SELECT ON TABLE public.repositories TO anon, authenticated;

CREATE POLICY "Read sample repository" ON public.repositories
  FOR SELECT TO anon, authenticated
  USING (is_sample IS TRUE);