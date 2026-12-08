// Disposable, in-memory PostgreSQL only. No hosted connections or .env loading.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
const enginePath = process.env.BUS_PGLITE_MODULE;
test('profiles, check-ins and Journal enforce authenticated CRUD, isolation and timestamp protection in PostgreSQL', {
  skip: !enginePath && 'Set BUS_PGLITE_MODULE to a temporary PGlite installation',
}, async () => {
  const { PGlite } = await import(pathToFileURL(enginePath).href);
  const db = new PGlite();
  const a = '11111111-1111-4111-8111-111111111111';
  const b = '22222222-2222-4222-8222-222222222222';
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
      INSERT INTO auth.users VALUES ('${a}'),('${b}');`);
    const folder = new URL('../supabase/migrations/', import.meta.url);
    for (const name of readdirSync(folder).filter(n => n.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(name, folder), 'utf8'));
    await db.exec(readFileSync(new URL('../supabase/tests/sprint4_read_only_audit.sql', import.meta.url), 'utf8'));
    // Ledger fixtures exist only in this disposable engine, never in Supabase.
    await db.exec(`CREATE SCHEMA supabase_migrations;
      CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY);
      INSERT INTO supabase_migrations.schema_migrations VALUES
      ('20261116000100'),('20261116000200'),('20261116000300'),('unexpected-local-fixture');`);
    const ledger = await db.query(readFileSync(new URL('../supabase/tests/sprint4_read_only_migration_ledger.sql', import.meta.url), 'utf8'));
    assert(ledger.rows.some(row => row.version === '20261205000100' && row.status === 'repository_only_review'));
    assert(ledger.rows.some(row => row.version === 'unexpected-local-fixture' && row.status === 'recorded_only_review'));
    assert.equal(ledger.rows.filter(row => row.status === 'recorded_and_in_repository').length, 3);
    const signIn = async userId => {
      await db.exec('RESET ROLE');
      await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [userId]);
      await db.exec('SET ROLE authenticated');
    };
    for (const [table, ownerColumn, valueColumn] of [
      ['profiles', 'id', 'display_name'], ['check_ins', 'user_id', 'emotion'], ['journal_entries', 'user_id', 'content'],
    ]) {
      await signIn(a);
      const created = (await db.query(`INSERT INTO public.${table}(${ownerColumn},${valueColumn}) VALUES($1,$2) RETURNING *`, [a, 'Synthetic fixture'])).rows[0];
      assert.equal(created[ownerColumn], a);
      assert.equal((await db.query(`SELECT id FROM public.${table} WHERE id=$1`, [created.id])).rows.length, 1);
      const updated = (await db.query(`UPDATE public.${table} SET ${valueColumn}=$1 WHERE id=$2 RETURNING *`, ['Synthetic edit', created.id])).rows[0];
      assert.equal(updated[valueColumn], 'Synthetic edit');
      assert.equal(updated.created_at.getTime(), created.created_at.getTime());
      if (table === 'journal_entries') {
        // Separate statements commit separately; wait locally to exceed ms precision.
        await new Promise(resolve => setTimeout(resolve, 5));
        const next = (await db.query(`UPDATE public.journal_entries SET content='Second edit' WHERE id=$1 RETURNING updated_at`, [created.id])).rows[0];
        assert(next.updated_at.getTime() > created.updated_at.getTime());
      }
      await assert.rejects(db.query(`UPDATE public.${table} SET created_at=created_at-interval '1 day' WHERE id=$1`, [created.id]), error => error.code === '23514');
      await assert.rejects(db.query(`UPDATE public.${table} SET ${ownerColumn}=$1 WHERE id=$2`, [b, created.id]), error => error.code === '42501');
      await assert.rejects(db.query(`INSERT INTO public.${table}(${ownerColumn},${valueColumn}) VALUES($1,$2)`, [b, 'Foreign owner']), error => error.code === '42501');
      await signIn(b);
      assert.equal((await db.query(`SELECT id FROM public.${table} WHERE id=$1`, [created.id])).rows.length, 0);
      assert.equal((await db.query(`UPDATE public.${table} SET ${valueColumn}='Foreign edit' WHERE id=$1 RETURNING id`, [created.id])).rows.length, 0);
      assert.equal((await db.query(`DELETE FROM public.${table} WHERE id=$1 RETURNING id`, [created.id])).rows.length, 0);
      const ownB = (await db.query(`INSERT INTO public.${table}(${ownerColumn},${valueColumn}) VALUES($1,$2) RETURNING id`, [b, 'B fixture'])).rows[0];
      assert.equal((await db.query(`SELECT id FROM public.${table} WHERE id=$1`, [ownB.id])).rows.length, 1);
      await db.query(`DELETE FROM public.${table} WHERE id=$1`, [ownB.id]);
      await signIn(a);
      assert.equal((await db.query(`DELETE FROM public.${table} WHERE id=$1 RETURNING id`, [created.id])).rows.length, 1);
      await db.exec('RESET ROLE; SET ROLE anon');
      for (const sql of [
        `SELECT * FROM public.${table}`,
        `INSERT INTO public.${table}(${ownerColumn},${valueColumn}) VALUES('${a}','Denied')`,
        `UPDATE public.${table} SET ${valueColumn}='Denied'`,
        `DELETE FROM public.${table}`,
      ]) await assert.rejects(db.exec(sql), error => error.code === '42501');
    }
    await signIn('');
    for (const [table, ownerColumn, valueColumn] of [
      ['profiles', 'id', 'display_name'], ['check_ins', 'user_id', 'emotion'],
      ['journal_entries', 'user_id', 'content'],
    ]) {
      assert.equal((await db.query(`SELECT id FROM public.${table}`)).rows.length, 0);
      await assert.rejects(db.query(`INSERT INTO public.${table}(${ownerColumn},${valueColumn}) VALUES($1,$2)`, [a, 'No JWT subject']), error => error.code === '42501');
    }
    assert.equal((await db.query('SELECT id FROM public.reflections')).rows.length, 0);
    await assert.rejects(db.query('INSERT INTO public.reflections(user_id,situation,facts,assumptions) VALUES($1,$2,$3,$4)', [a, 'No subject', 'Fact', 'Assumption']), error => error.code === '42501');
    await db.exec('RESET ROLE; SET ROLE anon');
    for (const sql of [
      'SELECT * FROM public.reflections',
      `INSERT INTO public.reflections(user_id,situation,facts,assumptions) VALUES('${a}','x','y','z')`,
      "UPDATE public.reflections SET situation='Denied'", 'DELETE FROM public.reflections',
    ]) await assert.rejects(db.exec(sql), error => error.code === '42501');
    await db.exec('RESET ROLE');
    for (const table of ['profiles', 'check_ins', 'journal_entries', 'reflections']) assert.equal((await db.query(`SELECT count(*)::int AS count FROM public.${table}`)).rows[0].count, 0);
  } finally { await db.close(); }
});
