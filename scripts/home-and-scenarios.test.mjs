// Actual page output and route selection with synthetic auth; no credentials,
// hosted requests or paid model calls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AuthSessionMissingError} from '@supabase/supabase-js';
import ts from 'typescript';
const nativeRequire=createRequire(import.meta.url);
function harness({signedIn=false,configured=true,authError=null}={}) {
  const authPaths=[];
  const mocks={
    'next/link':{default:({href,children,...props})=>React.createElement('a',{href,...props},children)},
    'next/navigation':{notFound(){throw Error('NOT_FOUND');}},
    '@/app/components/app-shell':{AppShell:({children})=>React.createElement('main',null,children)},
    '@/lib/supabase/config':{isSupabaseConfigured:()=>configured},
    '@/lib/supabase/server':{createClient:async()=>({auth:{getUser:async()=>({data:{user:signedIn?{email:'synthetic@example.test',user_metadata:{display_name:'Test Person'}}:null},error:authError})}})},
    '@/lib/auth/require-user':{requireUser:async path=>{authPaths.push(path);return {email:'synthetic@example.test'};}},
    '@/lib/simulator/limits':{developmentUnlimitedStarts:()=>false,developmentBudgetOverride:()=>undefined},
    './simulator':{Simulator:()=>null},
  };
  const cache=new Map();
  function load(path) {
    if(cache.has(path))return cache.get(path).exports;
    const source=ts.transpileModule(readFileSync(new URL(`../${path}`,import.meta.url),'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
    const mod={exports:{}};cache.set(path,mod);
    new Function('exports','require','module',source)(mod.exports,name=>{
      if(Object.hasOwn(mocks,name))return mocks[name];
      if(name.startsWith('@/'))return load(`${name.slice(2)}.ts`);
      if(name.startsWith('.'))return load(`${path.slice(0,path.lastIndexOf('/'))}/${name.slice(2)}.ts`);
      return nativeRequire(name);
    },mod);return mod.exports;
  }
  return {load,authPaths};
}
test('signed-in home highlights all four working tools and all six scenario deep links',async()=>{
  const h=harness({signedIn:true});const html=renderToStaticMarkup(await h.load('app/page.tsx').default());
  for(const route of ['/check-in','/journal','/reflections','/simulator','/account'])assert(html.includes(`href="${route}"`));
  for(const {id,title} of h.load('lib/simulator/scenarios.ts').SCENARIOS){assert(html.includes(`href="/simulator?scenario=${id}"`));assert(html.includes(title.replaceAll("'",'&#x27;')));}
  assert(html.includes('Welcome back, Test'));assert(!html.includes('IN DEVELOPMENT'));assert(!html.includes('More tools are on the way'));
  assert(html.includes('Simulator responses are shared with OpenAI only after you consent'));
});
test('guest home previews the same features without claiming access to private records',async()=>{
  const h=harness();const html=renderToStaticMarkup(await h.load('app/page.tsx').default());
  for(const route of ['/signup','/login','/check-in','/journal','/reflections','/simulator'])assert(html.includes(`href="${route}"`));
  assert.equal((html.match(/SIGN IN TO USE/g)??[]).length,4);assert.equal((html.match(/href="\/simulator\?scenario=/g)??[]).length,6);
  assert(!html.includes('IN DEVELOPMENT'));assert(!html.includes('href="/account"'));assert(!html.includes('synthetic@example.test'));
});
test('home retains unconfigured and missing-session handling while surfacing unexpected auth failure',async()=>{
  for(const options of [{configured:false},{authError:new AuthSessionMissingError()}]) {
    const h=harness(options);const html=renderToStaticMarkup(await h.load('app/page.tsx').default());assert(html.includes('Welcome to your space'));
  }
  const h=harness({authError:Error('Synthetic auth failure')});await assert.rejects(h.load('app/page.tsx').default(),/Synthetic auth failure/);
});
test('scenario deep links select each known scenario and preserve it in the auth return path',async()=>{
  const h=harness();const Page=h.load('app/simulator/page.tsx').default;
  for(const scenario of h.load('lib/simulator/scenarios.ts').SCENARIOS) {
    const page=await Page({searchParams:Promise.resolve({scenario:scenario.id})});
    const nodes=[];function walk(n){if(Array.isArray(n)){n.forEach(walk);return;}if(!n||typeof n!=='object')return;nodes.push(n);walk(n.props?.children);}walk(page);
    assert(nodes.some(n=>n.props?.initialScenario===scenario.id));assert.equal(h.authPaths.at(-1),`/simulator?scenario=${scenario.id}`);
  }
});
test('unknown or repeated scenario query values return not-found before protected data is loaded',async()=>{
  const h=harness();const Page=h.load('app/simulator/page.tsx').default;
  for(const scenario of ['unknown','__proto__',['sharing-a-win','meeting-family']])await assert.rejects(Page({searchParams:Promise.resolve({scenario})}),/NOT_FOUND/);
  assert.equal(h.authPaths.length,0);
  await Page({searchParams:Promise.resolve({})});assert.equal(h.authPaths[0],'/simulator?scenario=feeling-ignored');
});
