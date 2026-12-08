// Real PostgreSQL in WASM, isolated in memory. No Supabase/network/env access.
// Install PGlite in a temporary folder, then pass its absolute entry point.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
const enginePath = process.env.BUS_PGLITE_MODULE;
test('all migrations coexist; reflection RLS, grants, validation and rollback', { skip: !enginePath && 'Set BUS_PGLITE_MODULE to a temporary PGlite installation' }, async () => {
  const { PGlite } = await import(pathToFileURL(enginePath).href);
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
      INSERT INTO auth.users VALUES ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');`);
    const folder = new URL('../supabase/migrations/', import.meta.url);
    for (const name of readdirSync(folder).filter(n => n.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(name, folder), 'utf8'));
    await db.exec(`SET bus.test_user_a='11111111-1111-4111-8111-111111111111'; SET bus.test_user_b='22222222-2222-4222-8222-222222222222';`);
    await db.exec(readFileSync(new URL('../supabase/tests/reflections_security.sql', import.meta.url), 'utf8'));
    assert.equal((await db.query('SELECT count(*)::int AS count FROM public.reflections')).rows[0].count, 0);
    await assert.rejects(db.exec(`INSERT INTO public.reflections(user_id,situation,facts,assumptions) VALUES ('99999999-9999-4999-8999-999999999999','valid','valid','valid')`), error => error.code === '23503');
  } finally { await db.close(); }
});
