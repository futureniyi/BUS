// Actual backend modules with mocked Supabase/Next boundaries. No env or network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';
import { AuthSessionMissingError } from '@supabase/supabase-js';
const nativeRequire = createRequire(import.meta.url);
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';
const input = { title: 'A moment', content: 'Something I noticed.' };
const entry = { ...input, id, user_id: owner, created_at: '2026-12-05T12:00:00Z', updated_at: '2026-12-05T12:00:00Z' };
function harness(state = {}) {
  const calls = [], cache = new Map();
  let operation = 'read';
  const response = () => {
    if (state.queryThrows) throw Error('PRIVATE_DETAIL');
    return { data: Object.hasOwn(state, 'data') ? state.data : operation === 'read' ? [entry] : operation === 'delete' ? { id } : entry, error: state.queryError ?? null };
  };
  const builder = {};
  for (const method of ['insert', 'update', 'delete', 'select', 'eq', 'order']) builder[method] = (...args) => {
    if (['insert', 'update', 'delete'].includes(method)) operation = method;
    calls.push([method, ...args]); return builder;
  };
  builder.single = builder.maybeSingle = async () => response();
  builder.then = (resolve, reject) => Promise.resolve().then(response).then(resolve, reject);
  const mocks = {
    'server-only': {},
    '@/lib/supabase/config': { isSupabaseConfigured: () => state.configured !== false },
    '@/lib/supabase/server': { createClient: async () => {
      if (state.clientThrows) throw Error('PRIVATE_DETAIL');
      return {
        auth: { getUser: async () => {
          calls.push(['auth']); if (state.authThrows) throw Error('PRIVATE_DETAIL');
          return { data: { user: state.signedOut ? null : { id: owner } }, error: state.authError ?? null };
        } },
        from: table => { calls.push(['from', table]); return builder; },
      };
    } },
    'next/cache': { revalidatePath: path => { calls.push(['refresh', path]); if (state.refreshThrows) throw Error('PRIVATE_DETAIL'); } },
  };
  function load(path) {
    if (cache.has(path)) return cache.get(path).exports;
    const output = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const loadedModule = { exports: {} }; cache.set(path, loadedModule);
    new Function('exports', 'require', 'module', output)(loadedModule.exports, name => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      return name.startsWith('@/lib/journal/') ? load(`${name.slice(2)}.ts`) : nativeRequire(name);
    }, loadedModule);
    return loadedModule.exports;
  }
  return { calls, server: load('lib/journal/server.ts'), validation: load('lib/journal/validation.ts'), actions: load('app/journal/actions.ts') };
}
const mutations = h => [
  () => h.server.createJournalEntry(input),
  () => h.server.updateJournalEntry(id, input),
  () => h.server.deleteJournalEntry(id),
];
test('Journal creation authenticates and writes only validated fields and verified owner', async () => {
  const h = harness(); const result = await h.server.createJournalEntry({ ...input, user_id: other, id: 'spoof', created_at: 'spoof', updated_at: 'spoof' });
  assert.equal(result.ok, true); assert.deepEqual(h.calls.find(c => c[0] === 'insert'), ['insert', { ...input, user_id: owner }]);
  assert(h.calls.some(c => c[0] === 'auth')); assert(h.calls.some(c => c[0] === 'from' && c[1] === 'journal_entries'));
});
test('Journal reads only verified owner in stable newest-first order', async () => {
  const h = harness(); assert.deepEqual(await h.server.getJournalEntries(), [entry]);
  assert.deepEqual(h.calls.filter(c => ['eq', 'order'].includes(c[0])), [
    ['eq', 'user_id', owner], ['order', 'created_at', { ascending: false }], ['order', 'id', { ascending: false }],
  ]);
  assert.deepEqual(await harness({ data: [] }).server.getJournalEntries(), []);
});
test('owned update and delete constrain both record ID and verified owner', async () => {
  for (const index of [1, 2]) {
    const h = harness(); assert.equal((await mutations(h)[index]()).ok, true);
    assert.deepEqual(h.calls.filter(c => c[0] === 'eq'), [['eq', 'id', id], ['eq', 'user_id', owner]]);
    if (index === 1) assert.deepEqual(h.calls.find(c => c[0] === 'update'), ['update', input]);
  }
});
test('foreign or nonexistent update/delete results fail rather than claiming success', async () => {
  for (const index of [1, 2]) {
    const h = harness({ data: null }); assert.equal((await mutations(h)[index]()).ok, false);
    assert(h.calls.some(c => c[0] === 'eq' && c[1] === 'user_id' && c[2] === owner));
  }
  await assert.rejects(harness({ data: [{ ...entry, user_id: other }] }).server.getJournalEntries(), /could not load/);
  for (const index of [0, 1]) assert.equal((await mutations(harness({ data: { ...entry, user_id: other } }))[index]()).ok, false);
});
test('all Journal operations reject signed-out and missing-session callers before queries', async () => {
  for (const state of [{ signedOut: true }, { signedOut: true, authError: new AuthSessionMissingError() }]) {
    for (let index = 0; index < 3; index++) {
      const h = harness(state); assert.equal((await mutations(h)[index]()).error.code, 'AUTH_REQUIRED'); assert(!h.calls.some(c => c[0] === 'from'));
    }
    const h = harness(state); await assert.rejects(h.server.getJournalEntries(), error => error.code === 'AUTH_REQUIRED'); assert(!h.calls.some(c => c[0] === 'from'));
  }
});
test('missing configuration and unexpected auth failures are sanitized for every operation', async () => {
  for (const state of [{ configured: false }, { clientThrows: true }, { authThrows: true }, { authError: Error('PRIVATE_DETAIL') }]) {
    for (let index = 0; index < 3; index++) {
      const h = harness(state); const result = await mutations(h)[index](); assert.equal(result.ok, false); assert(!JSON.stringify(result).includes('PRIVATE_DETAIL')); assert(!h.calls.some(c => c[0] === 'from'));
    }
    await assert.rejects(harness(state).server.getJournalEntries(), error => !error.message.includes('PRIVATE_DETAIL'));
  }
});
test('Journal validation rejects malformed or blank content and invalid titles/limits', async () => {
  const invalid = [null, [], 'text', {}, ...[null, 3, '', ' \t\n\r\f\v', 'x'.repeat(10001)].map(content => ({ content })), { ...input, title: 3 }, { ...input, title: 'x'.repeat(121) }];
  for (const value of invalid) {
    const h = harness(); assert.equal((await h.server.createJournalEntry(value)).error.code, 'VALIDATION_ERROR');
    assert.equal((await h.server.updateJournalEntry(id, value)).error.code, 'VALIDATION_ERROR'); assert.deepEqual(h.calls, []);
  }
  for (const badId of [undefined, null, 3, '', ' \n']) {
    const h = harness(); assert.equal((await h.server.updateJournalEntry(badId, input)).error.code, 'VALIDATION_ERROR'); assert.equal((await h.server.deleteJournalEntry(badId)).error.code, 'VALIDATION_ERROR'); assert.deepEqual(h.calls, []);
  }
});
test('optional titles normalize to null; content formatting and boundary lengths remain supported', () => {
  const { validation } = harness();
  for (const title of [undefined, null, '', ' \t']) assert.deepEqual(validation.validateJournalInput({ title, content: ' first\nsecond ' }).data, { title: null, content: 'first\nsecond' });
  assert.equal(validation.validateJournalInput({ title: 'x'.repeat(120), content: 'x'.repeat(10000) }).ok, true);
});
test('database failures and thrown errors never expose private detail', async () => {
  for (const state of [{ queryThrows: true }, { queryError: { message: 'PRIVATE_DETAIL' } }]) {
    for (let index = 0; index < 3; index++) { const result = await mutations(harness(state))[index](); assert.equal(result.ok, false); assert(!JSON.stringify(result).includes('PRIVATE_DETAIL')); }
    await assert.rejects(harness(state).server.getJournalEntries(), error => error.name === 'JournalReadError' && !error.message.includes('PRIVATE_DETAIL'));
  }
});
test('null query response is a load failure rather than an empty Journal', async () => {
  await assert.rejects(harness({ data: null }).server.getJournalEntries(), error => error.code === 'LOAD_FAILED');
});
test('all Journal actions independently authenticate and refresh only successful mutations', async () => {
  for (const action of ['saveJournalEntry', 'editJournalEntry', 'removeJournalEntry']) {
    for (const signedOut of [false, true]) {
      const h = harness({ signedOut }); const result = await h.actions[action](...(action === 'saveJournalEntry' ? [input] : [id, input]));
      assert.equal(result.ok, !signedOut); assert(h.calls.some(c => c[0] === 'auth'));
      assert.equal(h.calls.filter(c => c[0] === 'refresh').length, signedOut ? 0 : 1);
    }
    const h = harness({ queryError: { message: 'PRIVATE_DETAIL' } });
    assert.equal((await h.actions[action](...(action === 'saveJournalEntry' ? [input] : [id, input]))).ok, false);
    assert(!h.calls.some(c => c[0] === 'refresh'));
  }
});
test('confirmed Journal create/update/delete remain successful when cache revalidation fails', async () => {
  for (const action of ['saveJournalEntry', 'editJournalEntry', 'removeJournalEntry']) {
    const h = harness({ refreshThrows: true }); const result = await h.actions[action](...(action === 'saveJournalEntry' ? [input] : [id, input]));
    assert.equal(result.ok, true); if (action !== 'removeJournalEntry') assert.equal(result.entry.id, id);
    assert.deepEqual(h.calls.filter(c => c[0] === 'refresh'), [['refresh', '/journal']]);
    assert.equal(h.calls.filter(c => ['insert', 'update', 'delete'].includes(c[0])).length, 1);
  }
});
