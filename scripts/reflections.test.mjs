// Local tests of actual TypeScript modules; all external services are mocked.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';
import { AuthSessionMissingError } from '@supabase/supabase-js';
const nativeRequire = createRequire(import.meta.url);
const owner = '11111111-1111-4111-8111-111111111111';
const id = '33333333-3333-4333-8333-333333333333';
const input = { situation: 'No reply yet', facts: 'I sent a message yesterday.', assumptions: 'They might be busy.' };
function harness(state = {}) {
  const calls = [], cache = new Map();
  const saved = { ...input, id, user_id: owner, perspective: null, next_step: null, created_at: '2026-12-05T12:00:00Z', prompt_version: 'facts-assumptions-v1' };
  const response = () => {
    if (state.queryThrows) throw Error('PRIVATE_DETAIL');
    return { data: state.data === undefined ? saved : state.data, error: state.queryError ?? null, count: state.count ?? 0 };
  };
  const builder = {};
  for (const method of ['insert', 'select', 'eq', 'order', 'range']) builder[method] = (...args) => { calls.push([method, ...args]); return builder; };
  for (const method of ['single', 'maybeSingle', 'returns']) builder[method] = async () => response();
  const mocks = {
    'server-only': {},
    '@/lib/supabase/config': { isSupabaseConfigured: () => state.configured !== false },
    '@/lib/supabase/server': { createClient: async () => ({
      auth: { getUser: async () => { calls.push(['auth']); return { data: { user: state.signedOut ? null : { id: owner } }, error: state.authError ?? null }; } },
      from: table => { calls.push(['from', table]); return builder; },
    }) },
    'next/cache': { revalidatePath: path => { calls.push(['refresh', path]); if (state.refreshThrows) throw Error('PRIVATE_DETAIL'); } },
  };
  function load(path) {
    if (cache.has(path)) return cache.get(path).exports;
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const loadedModule = { exports: {} }; cache.set(path, loadedModule);
    new Function('exports', 'require', 'module', output)(loadedModule.exports, name => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      return name.startsWith('@/lib/reflections/') ? load(`${name.slice(2)}.ts`) : nativeRequire(name);
    }, loadedModule);
    return loadedModule.exports;
  }
  return { calls, server: load('lib/reflections/server.ts'), validation: load('lib/reflections/validation.ts'), actions: load('app/reflections/actions.ts') };
}
test('required answers reject missing, blank, whitespace and wrong types', () => {
  const { validation } = harness();
  for (const field of ['situation', 'facts', 'assumptions']) for (const value of [undefined, null, '', ' \t\n\r\f\v', 7, {}]) {
    const result = validation.validateReflectionInput({ ...input, [field]: value });
    assert.equal(result.ok, false); assert(result.error.fieldErrors[field]);
  }
});
test('multiline text survives; optional blank answers become null', () => {
  const { validation } = harness();
  const result = validation.validateReflectionInput({ ...input, facts: ' first\nsecond ', perspective: '\t', next_step: null });
  assert.equal(result.ok, true); assert.equal(result.data.facts, ' first\nsecond '); assert.equal(result.data.perspective, null);
});
test('malformed inputs and ownership/generated-field spoofing never reach database', async () => {
  for (const value of [null, [], new Date(), ...['user_id', 'id', 'created_at', 'prompt_version'].map(key => ({ ...input, [key]: 'spoof' }))]) {
    const h = harness(); assert.equal((await h.server.createReflection(value)).ok, false); assert.deepEqual(h.calls, []);
  }
});
test('save authenticates and derives owner; generated fields are omitted', async () => {
  const h = harness(); assert.equal((await h.server.createReflection(input)).ok, true);
  assert.deepEqual(h.calls.find(c => c[0] === 'insert')[1], { ...input, perspective: null, next_step: null, user_id: owner });
  assert(h.calls.some(c => c[0] === 'auth'));
});
test('signed-out, missing-session and unconfigured saves are blocked', async () => {
  for (const state of [{ signedOut: true }, { authError: new AuthSessionMissingError() }, { configured: false }]) {
    const h = harness(state); assert.equal((await h.server.createReflection(input)).ok, false); assert(!h.calls.some(c => c[0] === 'from'));
  }
});
test('failed saves and wrong-owner responses are sanitized', async () => {
  for (const state of [{ queryError: { message: 'PRIVATE_DETAIL' } }, { queryThrows: true }, { data: null }, { data: { user_id: 'other' } }]) {
    const result = await harness(state).server.createReflection(input); assert.equal(result.ok, false); assert(!JSON.stringify(result).includes('PRIVATE_DETAIL'));
  }
});
test('history paginates and filters by verified owner with stable ordering', async () => {
  const h = harness({ data: [], count: 21 }); const result = await h.server.getReflections(2);
  assert.equal(result.total, 21); assert.deepEqual(h.calls.filter(c => ['eq', 'order', 'range'].includes(c[0])), [
    ['eq', 'user_id', owner], ['order', 'created_at', { ascending: false }], ['order', 'id', { ascending: false }], ['range', 20, 39],
  ]);
  for (const page of [0, -1, NaN, 1.5, Number.MAX_SAFE_INTEGER]) await assert.rejects(h.server.getReflections(page));
});
test('detail requires owner filter; missing or malformed IDs return null', async () => {
  const h = harness(); assert.equal((await h.server.getReflection(id)).id, id);
  assert.deepEqual(h.calls.filter(c => c[0] === 'eq'), [['eq', 'id', id], ['eq', 'user_id', owner]]);
  assert.equal(await harness({ data: null }).server.getReflection(id), null);
  assert.equal(await h.server.getReflection('invalid'), null);
  await assert.rejects(harness({ data: { user_id: 'other' } }).server.getReflection(id));
});
test('load failures remain distinguishable from empty histories and do not leak details', async () => {
  for (const state of [{ signedOut: true }, { queryThrows: true }, { queryError: { message: 'PRIVATE_DETAIL' } }]) {
    await assert.rejects(harness(state).server.getReflections(), error => error.name === 'ReflectionReadError' && !error.message.includes('PRIVATE_DETAIL'));
  }
});
test('action refreshes only confirmed saves and preserves success if refresh fails', async () => {
  const h = harness(); assert.equal((await h.actions.saveReflection(input)).ok, true); assert(h.calls.some(c => c[0] === 'refresh' && c[1] === '/reflections'));
  const fail = harness({ signedOut: true }); assert.equal((await fail.actions.saveReflection(input)).ok, false); assert(!fail.calls.some(c => c[0] === 'refresh'));
  const result = await harness({ refreshThrows: true }).actions.saveReflection(input); assert.equal(result.ok, true); assert.equal(result.refreshRequired, true);
});
