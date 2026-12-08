-- Additive migration: production simulator_claim remains unchanged.
-- Only the development server opts into this service-role-only function.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE FUNCTION public.simulator_claim_testing(p_user uuid, p_session uuid, p_expected integer, p_daily_calls integer)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE s public.simulator_sessions; token uuid; day_start timestamptz;
BEGIN
  -- Same lock and ledger as production: no reset, refund or parallel overspend.
  PERFORM pg_advisory_xact_lock(8723401);
  day_start := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  SELECT * INTO s FROM public.simulator_sessions WHERE id=p_session AND user_id=p_user FOR UPDATE;
  IF NOT FOUND OR p_expected IS NULL OR s.expires_at <= now() OR s.turn_count <> p_expected OR s.turn_count >= 5
    OR s.busy_until > now() THEN RAISE EXCEPTION 'Session unavailable or stale'; END IF;
  IF p_daily_calls IS NULL OR p_daily_calls NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Invalid budget'; END IF;
  IF (SELECT count(*) FROM public.simulator_usage WHERE kind='turn' AND created_at>=day_start) >= p_daily_calls
    THEN RAISE EXCEPTION 'Simulator shared daily quota reached'; END IF;
  IF (SELECT count(*) FROM public.simulator_usage WHERE user_id=p_user AND kind='turn' AND created_at>=day_start) >= p_daily_calls
    THEN RAISE EXCEPTION 'Simulator user daily quota reached'; END IF;
  IF EXISTS(SELECT 1 FROM public.simulator_usage WHERE user_id=p_user AND kind='turn' AND created_at>now()-interval '3 seconds')
    THEN RAISE EXCEPTION 'Simulator cooldown quota reached'; END IF;
  token := gen_random_uuid();
  INSERT INTO public.simulator_usage(id,user_id,kind) VALUES(token,p_user,'turn');
  UPDATE public.simulator_sessions SET claim=token, busy_until=now()+interval '90 seconds' WHERE id=p_session;
  RETURN token;
END $$;
REVOKE ALL ON FUNCTION public.simulator_claim_testing(uuid,uuid,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.simulator_claim_testing(uuid,uuid,integer,integer) TO service_role;
COMMIT;
