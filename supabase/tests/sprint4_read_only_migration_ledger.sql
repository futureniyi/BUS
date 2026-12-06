-- SELECT only. Run AFTER the audit confirms this ledger table exists.
-- Missing table/permission means ledger status is unverified; do not create it.
-- Version presence does not prove schema equality or that SQL content matches.
WITH expected(version) AS (VALUES
  ('20261116000100'),('20261116000200'),('20261116000300'),('20261205000100')
), recorded AS (
  SELECT version::text FROM supabase_migrations.schema_migrations
)
SELECT coalesce(e.version,r.version) AS version,
       CASE WHEN e.version IS NULL THEN 'recorded_only_review'
            WHEN r.version IS NULL THEN 'repository_only_review'
            ELSE 'recorded_and_in_repository' END AS status
FROM expected e FULL JOIN recorded r ON e.version=r.version
ORDER BY version;
