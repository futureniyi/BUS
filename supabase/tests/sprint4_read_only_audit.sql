-- Catalog inspection only: no user records, tokens, writes or role/session changes.
-- Run in the intended development project's SQL Editor as its administrator.
-- Compare output with all four repository migrations; this is NOT an end-user test.

SELECT to_regclass('supabase_migrations.schema_migrations') AS migration_ledger;

WITH expected(table_name) AS (VALUES ('profiles'),('check_ins'),('journal_entries'),('reflections'))
SELECT e.table_name, c.oid IS NOT NULL AS exists,
       c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS force_rls,
       pg_get_userbyid(c.relowner) AS table_owner
FROM expected e LEFT JOIN pg_namespace n ON n.nspname='public'
LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=e.table_name AND c.relkind='r'
ORDER BY e.table_name;

SELECT r.role_name, has_schema_privilege(r.role_name,'public','USAGE') AS public_schema_access
FROM (VALUES ('anon'),('authenticated')) AS r(role_name);

SELECT r.role_name,c.relname AS table_name,p.privilege,
       has_table_privilege(r.role_name,c.oid,p.privilege) AS allowed
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN (VALUES ('anon'),('authenticated')) AS r(role_name)
CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) AS p(privilege)
WHERE n.nspname='public' AND c.relname IN ('profiles','check_ins','journal_entries','reflections') AND c.relkind='r'
ORDER BY c.relname,r.role_name,p.privilege;

-- Reflections has column INSERT grants, not a whole-table INSERT grant.
-- has_column_privilege includes effective table/PUBLIC/inherited privileges.
SELECT r.role_name,a.attname AS column_name,
       has_column_privilege(r.role_name,c.oid,a.attnum,'INSERT') AS can_insert,
       has_column_privilege(r.role_name,c.oid,a.attnum,'UPDATE') AS can_update
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
CROSS JOIN (VALUES ('anon'),('authenticated')) AS r(role_name)
WHERE n.nspname='public' AND c.relname='reflections'
ORDER BY r.role_name,a.attnum;

SELECT tablename,policyname,permissive,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname='public'
AND tablename IN ('profiles','check_ins','journal_entries','reflections')
ORDER BY tablename,cmd,policyname;

SELECT c.relname AS table_name,a.attname AS column_name,
       format_type(a.atttypid,a.atttypmod) AS data_type,a.attnotnull AS required,
       pg_get_expr(d.adbin,d.adrelid) AS default_expression
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
WHERE n.nspname='public' AND c.relname IN ('profiles','check_ins','journal_entries','reflections')
ORDER BY c.relname,a.attnum;

SELECT c.relname AS table_name,k.conname,k.convalidated,
       pg_get_constraintdef(k.oid) AS definition
FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('profiles','check_ins','journal_entries','reflections')
ORDER BY c.relname,k.conname;

SELECT tablename,indexname,indexdef FROM pg_indexes
WHERE schemaname='public' AND tablename IN ('profiles','check_ins','journal_entries','reflections')
ORDER BY tablename,indexname;

SELECT c.relname AS table_name,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE NOT t.tgisinternal AND n.nspname='public'
AND c.relname IN ('profiles','check_ins','journal_entries','reflections')
ORDER BY c.relname,t.tgname;

SELECT p.proname,p.prosecdef AS security_definer,p.proconfig,pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN ('set_bus_journal_updated_at','prevent_bus_created_at_change');
