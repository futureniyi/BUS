-- Prepared only: review and apply to the intended project separately.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE TABLE public.simulator_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('quiz', 'custom')),
  consent_version text NOT NULL DEFAULT 'simulator-v1' CHECK (consent_version = 'simulator-v1'),
  consent_at timestamptz NOT NULL DEFAULT now(),
  state jsonb NOT NULL DEFAULT '{"version":1,"turns":[],"climate":{"trust":50,"communication":40,"tension":55,"repair":45}}',
  turn_count integer NOT NULL DEFAULT 0 CHECK (turn_count BETWEEN 0 AND 5),
  claim uuid,
  busy_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
CREATE INDEX simulator_sessions_owner_idx ON public.simulator_sessions(user_id, created_at DESC);
CREATE TABLE public.simulator_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('start', 'turn')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX simulator_usage_day_idx ON public.simulator_usage(created_at, kind);
CREATE INDEX simulator_usage_owner_idx ON public.simulator_usage(user_id, created_at);
ALTER TABLE public.simulator_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulator_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.simulator_sessions, public.simulator_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.simulator_sessions TO authenticated;
GRANT ALL ON public.simulator_sessions, public.simulator_usage TO service_role;
CREATE POLICY simulator_read_own ON public.simulator_sessions FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id AND expires_at > now());

-- Only the authenticated application server (service_role) may mutate state or
-- reserve quota. Direct browser RPC calls cannot forge assessments or limits.
CREATE FUNCTION public.simulator_start(p_user uuid, p_mode text) RETURNS SETOF public.simulator_sessions
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(8723401);
  IF p_mode NOT IN ('quiz','custom') THEN RAISE EXCEPTION 'Invalid mode'; END IF;
  IF (SELECT count(*) FROM public.simulator_usage WHERE user_id=p_user AND kind='start' AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') >= 3
  THEN RAISE EXCEPTION 'Simulator quota reached'; END IF;
  INSERT INTO public.simulator_usage(user_id,kind) VALUES(p_user,'start');
  RETURN QUERY INSERT INTO public.simulator_sessions(user_id,mode) VALUES(p_user,p_mode) RETURNING *;
END $$;
CREATE FUNCTION public.simulator_claim(p_user uuid, p_session uuid, p_expected integer, p_daily_calls integer)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE s public.simulator_sessions; token uuid; day_start timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(8723401);
  day_start := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  SELECT * INTO s FROM public.simulator_sessions WHERE id=p_session AND user_id=p_user FOR UPDATE;
  IF NOT FOUND OR s.expires_at <= now() OR s.turn_count <> p_expected OR s.turn_count >= 5
    OR s.busy_until > now() THEN RAISE EXCEPTION 'Session unavailable or stale'; END IF;
  IF p_daily_calls NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Invalid budget'; END IF;
  IF (SELECT count(*) FROM public.simulator_usage WHERE kind='turn' AND created_at>=day_start) >= p_daily_calls
    OR (SELECT count(*) FROM public.simulator_usage WHERE user_id=p_user AND kind='turn' AND created_at>=day_start) >= 20
    OR EXISTS(SELECT 1 FROM public.simulator_usage WHERE user_id=p_user AND kind='turn' AND created_at>now()-interval '3 seconds')
    THEN RAISE EXCEPTION 'Simulator quota reached'; END IF;
  token := gen_random_uuid();
  INSERT INTO public.simulator_usage(id,user_id,kind) VALUES(token,p_user,'turn');
  UPDATE public.simulator_sessions SET claim=token, busy_until=now()+interval '90 seconds' WHERE id=p_session;
  RETURN token;
END $$;
REVOKE ALL ON FUNCTION public.simulator_start(uuid,text), public.simulator_claim(uuid,uuid,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.simulator_start(uuid,text), public.simulator_claim(uuid,uuid,integer,integer) TO service_role;
COMMIT;
