// Isolated PostgreSQL fixtures only; never load local credentials or contact Supabase.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
const enginePath=process.env.BUS_PGLITE_MODULE;
test('simulator SQL enforces ownership, server-only mutations, durable budgets and turn reservations', {skip:!enginePath&&'Set BUS_PGLITE_MODULE to temporary PGlite'},async()=>{
  const {PGlite}=await import(pathToFileURL(enginePath).href);const db=new PGlite();
  const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
  try {
    await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth,public TO anon,authenticated,service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
      INSERT INTO auth.users VALUES('${a}'),('${b}');`);
    const folder=new URL('../supabase/migrations/',import.meta.url);
    for(const name of readdirSync(folder).filter(n=>n.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(name,folder),'utf8'));
    await db.exec('SET ROLE service_role');
    const start=async(user=a)=>(await db.query('SELECT * FROM public.simulator_start($1,$2)',[user,'quiz'])).rows[0];
    const session=await start();assert.equal(session.consent_version,'simulator-v1');assert.equal(session.turn_count,0);
    assert.equal(session.state.climate.trust,50);
    const signIn=async(user)=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec('SET ROLE authenticated');};
    await signIn(a);assert.equal((await db.query('SELECT id FROM public.simulator_sessions')).rows.length,1);
    for(const sql of [
      `INSERT INTO public.simulator_sessions(user_id,mode)VALUES('${a}','quiz')`,
      `UPDATE public.simulator_sessions SET turn_count=5`, `DELETE FROM public.simulator_sessions`,
      `SELECT * FROM public.simulator_usage`,
      `SELECT * FROM public.simulator_start('${a}','quiz')`,
      `SELECT public.simulator_claim('${a}','${session.id}',0,2000)`,
    ])await assert.rejects(db.exec(sql),e=>e.code==='42501');
    await signIn(b);assert.equal((await db.query('SELECT id FROM public.simulator_sessions')).rows.length,0);
    await signIn('');assert.equal((await db.query('SELECT id FROM public.simulator_sessions')).rows.length,0);
    await db.exec('RESET ROLE;SET ROLE anon');await assert.rejects(db.query('SELECT * FROM public.simulator_sessions'),e=>e.code==='42501');
    await db.exec('RESET ROLE;SET ROLE service_role');
    const claim=async(user=a,sid=session.id,expected=0,limit=25)=>(await db.query('SELECT public.simulator_claim($1,$2,$3,$4) AS claim',[user,sid,expected,limit])).rows[0].claim;
    await assert.rejects(claim(b),/unavailable/);await assert.rejects(claim(a,session.id,1),/stale/);
    const token=await claim();assert.match(token,/^[0-9a-f-]{36}$/);
    await assert.rejects(claim(),/busy|unavailable|stale/);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.simulator_usage WHERE kind='turn'")).rows[0].n,1);
    // CAS prevents an expired worker from writing over a newer reservation.
    assert.equal((await db.query("UPDATE public.simulator_sessions SET turn_count=1 WHERE id=$1 AND claim=$2 RETURNING id",[session.id,'99999999-9999-4999-8999-999999999999'])).rows.length,0);
    await db.query("UPDATE public.simulator_sessions SET busy_until=now()-interval '1 second' WHERE id=$1",[session.id]);
    await assert.rejects(claim(),/quota/); // burst limit remains after claim expiry
    await db.exec("UPDATE public.simulator_usage SET created_at=now()-interval '10 seconds' WHERE kind='turn'");
    await assert.rejects(claim(a,session.id,0,1),/quota/); // shared daily cap
    const nextToken=await claim();assert.notEqual(token,nextToken);
    await start();await start();await assert.rejects(start(),/quota/);
    const other=await start(b);assert(other.id); // quotas isolated by owner
    await db.query("UPDATE public.simulator_sessions SET expires_at=now()-interval '1 second' WHERE id=$1",[other.id]);
    await assert.rejects(claim(b,other.id),/unavailable/);
    await signIn(b);assert.equal((await db.query('SELECT id FROM public.simulator_sessions')).rows.length,0);
    await db.exec('RESET ROLE;SET ROLE service_role');
    // Deleting content does not refund starts or call reservations.
    await db.query('DELETE FROM public.simulator_sessions WHERE user_id=$1',[a]);await assert.rejects(start(),/quota/);
    // Per-user daily call cap holds even when the shared budget has room.
    await db.exec('RESET ROLE');
    await db.query("INSERT INTO public.simulator_usage(user_id,kind,created_at) SELECT $1,'turn',now()-interval '10 seconds' FROM generate_series(1,20)",[b]);
    const b2=await start(b);
    await db.exec('SET ROLE service_role');await assert.rejects(claim(b,b2.id,0,2000),/quota/);
    // Completed sessions reject any further turn.
    await db.query('UPDATE public.simulator_sessions SET turn_count=5 WHERE id=$1',[b2.id]);await assert.rejects(claim(b,b2.id,5,2000),/stale/);
  }finally{await db.close();}
});
test('testing turn quota preserves old reservations and production limits while enforcing forty-attempt cap', {skip:!enginePath&&'Set BUS_PGLITE_MODULE to temporary PGlite'},async()=>{
  const {PGlite}=await import(pathToFileURL(enginePath).href);const db=new PGlite();
  const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
  try {
    await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth,public TO anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
      INSERT INTO auth.users VALUES('${a}'),('${b}');`);
    const folder=new URL('../supabase/migrations/',import.meta.url);for(const name of readdirSync(folder).filter(n=>n.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(name,folder),'utf8'));
    await db.exec('SET ROLE service_role');
    const session=(await db.query('SELECT * FROM public.simulator_start($1,$2)',[a,'quiz'])).rows[0];
    await db.query("INSERT INTO public.simulator_usage(user_id,kind,created_at) SELECT $1,'turn',now()-interval '10 seconds' FROM generate_series(1,20)",[a]);
    const count=async()=>(await db.query("SELECT count(*)::int AS n FROM public.simulator_usage WHERE kind='turn'")).rows[0].n;
    const claim=async(user=a,sid=session.id,limit=40)=>(await db.query('SELECT public.simulator_claim_testing($1,$2,0,$3) AS token',[user,sid,limit])).rows[0].token;
    assert.equal(await count(),20);
    await assert.rejects(db.query('SELECT public.simulator_claim($1,$2,0,100)',[a,session.id]),/quota/);
    await assert.rejects(claim(b),/unavailable/);
    for(const limit of [0,2001,null])await assert.rejects(claim(a,session.id,limit),/budget/);
    await assert.rejects(db.query('SELECT public.simulator_claim_testing($1,$2,NULL,40)',[a,session.id]),/unavailable/);
    const token=await claim();assert.match(token,/^[0-9a-f-]{36}$/);assert.equal(await count(),21);
    // A repeated in-flight claim is rejected without consuming another attempt.
    await assert.rejects(claim(),/unavailable/);assert.equal(await count(),21);
    await db.query("UPDATE public.simulator_sessions SET busy_until=now()-interval '1 second' WHERE id=$1",[session.id]);
    await assert.rejects(claim(),/cooldown/);assert.equal(await count(),21);
    await db.exec("UPDATE public.simulator_usage SET created_at=now()-interval '10 seconds' WHERE kind='turn'");
    await db.query("INSERT INTO public.simulator_usage(user_id,kind,created_at) SELECT $1,'turn',now()-interval '10 seconds' FROM generate_series(1,19)",[a]);
    assert.equal(await count(),40);await assert.rejects(claim(),/shared daily/);assert.equal(await count(),40);
    // Existing production RPC still rejects at its own per-user limit.
    await assert.rejects(db.query('SELECT public.simulator_claim($1,$2,0,100)',[a,session.id]),/quota/);
    for(const role of ['anon','authenticated']) {
      await db.exec(`RESET ROLE;SET ROLE ${role}`);await assert.rejects(claim(),e=>e.code==='42501');
    }
  }finally{await db.close();}
});
