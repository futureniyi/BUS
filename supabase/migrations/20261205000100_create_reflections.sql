-- New objects only. Apply only after approved migration-history reconciliation.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public.reflections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  situation text NOT NULL CHECK (situation ~ '[^[:space:]]'),
  facts text NOT NULL CHECK (facts ~ '[^[:space:]]'),
  assumptions text NOT NULL CHECK (assumptions ~ '[^[:space:]]'),
  perspective text,
  next_step text,
  prompt_version text NOT NULL DEFAULT 'facts-assumptions-v1'
    CHECK (prompt_version = 'facts-assumptions-v1'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reflections_user_created_idx
  ON public.reflections (user_id, created_at DESC, id DESC);

ALTER TABLE public.reflections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.reflections FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.reflections TO authenticated;
-- Users cannot override generated IDs, timestamps, or prompt versions, even
-- through direct REST requests. Completed records have no UPDATE/DELETE grants.
GRANT INSERT (user_id, situation, facts, assumptions, perspective, next_step)
  ON public.reflections TO authenticated;

CREATE POLICY reflections_select_own ON public.reflections
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY reflections_insert_own ON public.reflections
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

COMMIT;
