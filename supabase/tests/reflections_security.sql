-- Run ONLY against a local/disposable test database, or an explicitly approved
-- development project. Set bus.test_user_a/b to two existing dedicated Auth IDs
-- in this session first. Never insert/delete auth.users in a hosted project.
BEGIN;
DO $$
DECLARE
  a uuid := nullif(current_setting('bus.test_user_a', true), '')::uuid;
  b uuid := nullif(current_setting('bus.test_user_b', true), '')::uuid;
  saved_id uuid;
  answer text;
  field text;
  own_count integer;
BEGIN
  IF a IS NULL OR b IS NULL OR a = b OR
     NOT EXISTS (SELECT 1 FROM auth.users WHERE id = a) OR
     NOT EXISTS (SELECT 1 FROM auth.users WHERE id = b) THEN
    RAISE EXCEPTION 'Configure two distinct existing dedicated test Auth IDs';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.reflections(user_id,situation,facts,assumptions)
    VALUES(a,'BUS rollback test','Observed fact','Possible interpretation') RETURNING id INTO saved_id;
  IF NOT EXISTS (SELECT 1 FROM public.reflections WHERE id = saved_id AND created_at IS NOT NULL AND prompt_version = 'facts-assumptions-v1' AND perspective IS NULL) THEN
    RAISE EXCEPTION 'Own insert/read or defaults failed';
  END IF;
  RAISE NOTICE 'PASS own insert/read and generated defaults';

  FOREACH field IN ARRAY ARRAY['situation','facts','assumptions'] LOOP
    FOREACH answer IN ARRAY ARRAY['', ' ', E'\t\n\r\f', NULL] LOOP
      BEGIN
        EXECUTE format('INSERT INTO public.reflections(user_id,situation,facts,assumptions) VALUES ($1,$2,$3,$4)')
          USING a, CASE WHEN field='situation' THEN answer ELSE 'valid' END,
          CASE WHEN field='facts' THEN answer ELSE 'valid' END,
          CASE WHEN field='assumptions' THEN answer ELSE 'valid' END;
        RAISE EXCEPTION 'Invalid required answer accepted';
      EXCEPTION WHEN check_violation OR not_null_violation THEN NULL;
      END;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS required text validation';
  BEGIN
    INSERT INTO public.reflections(user_id,situation,facts,assumptions) VALUES(b,'x','y','z');
    RAISE EXCEPTION 'Foreign ownership insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  FOREACH field IN ARRAY ARRAY['id','created_at','prompt_version'] LOOP
    BEGIN
      EXECUTE format('INSERT INTO public.reflections(user_id,situation,facts,assumptions,%I) VALUES ($1,$2,$3,$4,DEFAULT)', field) USING a,'x','y','z';
      RAISE EXCEPTION 'Generated column override accepted';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  BEGIN
    UPDATE public.reflections SET created_at=now() WHERE id=saved_id;
    RAISE EXCEPTION 'Completed reflection update accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.reflections WHERE id=saved_id;
    RAISE EXCEPTION 'Completed reflection delete accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RAISE NOTICE 'PASS ownership spoofing, generated-column and mutation denial';

  PERFORM set_config('request.jwt.claim.sub', b::text, true);
  SELECT count(*) INTO own_count FROM public.reflections WHERE id=saved_id;
  IF own_count <> 0 THEN RAISE EXCEPTION 'Cross-user read leaked data'; END IF;
  INSERT INTO public.reflections(user_id,situation,facts,assumptions)
    VALUES(b,E'Normal text\nwith lines','Observed','Possibility');
  RAISE NOTICE 'PASS second-user isolation and multiline input';

  SET LOCAL ROLE anon;
  BEGIN
    PERFORM 1 FROM public.reflections LIMIT 1;
    RAISE EXCEPTION 'Anonymous read accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.reflections(user_id,situation,facts,assumptions) VALUES(a,'x','y','z');
    RAISE EXCEPTION 'Anonymous insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  RAISE NOTICE 'PASS anonymous denial; all fixture changes will roll back';
END;
$$;
ROLLBACK;
