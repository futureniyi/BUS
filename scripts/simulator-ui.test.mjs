// Actual component handlers and rendered element trees; no browser or external API.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';
const nativeRequire=createRequire(import.meta.url);
function elements(node){if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(elements);return [node,...elements(node.props?.children)];}
const find=(tree,type)=>elements(tree).find(n=>n.type===type);
const text=tree=>JSON.stringify(tree,(_,v)=>typeof v==='function'?undefined:v);
function harness(props) {
  const states=[],refs=[],calls=[],storage=new Map();let cursor=0,refCursor=0;
  const mocks={react:{useState(value){const i=cursor++;if(!(i in states))states[i]=value;return [states[i],next=>{states[i]=typeof next==='function'?next(states[i]):next;}];},useRef(value){const i=refCursor++;if(!(i in refs))refs[i]={current:value};return refs[i];},useEffect(){}},};
  const cache=new Map();
  function load(path){
    if(cache.has(path))return cache.get(path).exports;
    const output=ts.transpileModule(readFileSync(new URL(`../${path}`,import.meta.url),'utf8'),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
    const mod={exports:{}};cache.set(path,mod);
    new Function('exports','require','module',output)(mod.exports,name=>{
      if(name in mocks)return mocks[name];
      if(name.endsWith('.module.css'))return {default:new Proxy({},{get:(_,key)=>key})};
      if(name.startsWith('@/'))return load(`${name.slice(2)}.ts`);
      if(name.startsWith('.'))return load(`${path.slice(0,path.lastIndexOf('/'))}/${name.slice(2)}.ts`);
      return nativeRequire(name);
    },mod);return mod.exports;
  }
  const {Simulator}=load('app/simulator/simulator.tsx');
  const {INITIAL_STATE,EMPTY_SIGNALS}=load('lib/simulator/contracts.ts');
  const {advance}=load('lib/simulator/engine.ts');
  const session={id:'33333333-3333-4333-8333-333333333333',mode:'quiz',state:structuredClone(INITIAL_STATE)};
  const render=()=>{cursor=0;refCursor=0;return Simulator(props);};
  const button=label=>elements(render()).find(n=>n.type==='button'&&n.props.children===label);
  async function action(label,response){
    const originalFetch=globalThis.fetch,originalFrame=globalThis.requestAnimationFrame,originalStorage=globalThis.sessionStorage;
    globalThis.fetch=async(url,init)=>{calls.push(JSON.parse(init.body));if(response instanceof Error)throw response;return new Response(JSON.stringify(typeof response==='function'?response():response));};
    globalThis.requestAnimationFrame=fn=>{fn();return 1;};globalThis.sessionStorage={setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
    try {button(label).props.onClick();await new Promise(resolve=>setImmediate(resolve));}
    finally{globalThis.fetch=originalFetch;globalThis.requestAnimationFrame=originalFrame;globalThis.sessionStorage=originalStorage;}
  }
  return {render,button,action,calls,session,advance:(state,user,a)=>advance(state,user,{signals:structuredClone(EMPTY_SIGNALS),...a}),storage};
}
test('simulator requires consent in UI and explains processing, retention and both modes',()=>{
  const h=harness();assert.equal(h.button('Start practice').props.disabled,true);
  const tree=h.render();assert(text(tree).includes('OpenAI'));assert(text(tree).includes('24 hours'));assert(text(tree).includes('Quiz:'));assert(text(tree).includes('Custom response:'));
  elements(tree).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});
  assert.equal(h.button('Start practice').props.disabled,false);
});
test('start sends explicit consent, displays opening, stores only opaque resume ID and supports deletion',async()=>{
  const h=harness();await h.action('Start practice',{session:h.session});
  assert.deepEqual(h.calls[0],{action:'start',mode:'quiz',consent:true,scenario:'feeling-ignored'});
  assert.equal(find(h.render(),'meter').props.value,50);assert(text(h.render()).includes('I know I barely replied'));
  assert.equal([...h.storage.values()][0],h.session.id);
  assert(![...h.storage.values()].some(v=>v.includes('barely')));
  await h.action('End and delete practice',{deleted:true});assert.equal(h.storage.size,0);assert(h.button('Start practice'));
});
test('custom mode renders bounded text input and preserves draft after failure and same-turn reload',async()=>{
  const h=harness();elements(h.render()).find(n=>n.type==='input'&&n.props.value==='custom').props.onChange();
  await h.action('Start practice',{session:{...h.session,mode:'custom'}});
  let textarea=find(h.render(),'textarea');assert.equal(textarea.props.maxLength,1200);textarea.props.onChange({target:{value:'I need reliable contact.'}});
  await h.action('Reload practice',Error('Connection lost'));
  assert.equal(find(h.render(),'textarea').props.value,'I need reliable contact.');assert.equal(find(h.render(),'textarea').props.disabled,true);
  await h.action('Reload practice',{session:{...h.session,mode:'custom'}});
  assert.equal(find(h.render(),'textarea').props.value,'I need reliable contact.');assert.equal(find(h.render(),'textarea').props.disabled,false);
});
test('five-turn completion shows review with both contributions, alternatives and replay',async()=>{
  const h=harness();let state=h.session.state;
  for(let i=0;i<5;i++)state=h.advance(state,'I need to be heard.',{reply:'I hear you.',userAction:'boundary',partnerAction:'listen',userEffect:'You named a need.',partnerEffect:'Alex listened.',alternative:'Agree a contact plan.',outsideControl:'Alex chooses follow-through.'});
  await h.action('Start practice',{session:{...h.session,state}});
  assert.equal(find(h.render(),'form'),undefined);assert.equal(elements(h.render()).filter(n=>n.type==='details').length,6);
  for(const label of ['Your influence:','Alex’s contribution:','Outside your control:','Other possible outcomes'])assert(text(h.render()).includes(label));
  assert(h.button('Delete and replay'));
  await h.action('Delete and replay',{deleted:true});assert(h.button('Start practice'));assert.equal(h.button('Start practice').props.disabled,true);
});
test('quiz submission sends selected action and expected turn, then renders the saved reply',async()=>{
  const h=harness();await h.action('Start practice',{session:h.session});
  elements(h.render()).find(n=>n.type==='input'&&n.props.value==='boundary').props.onChange();
  assert.equal(h.button('Send response').props.disabled,false);
  const oldFetch=globalThis.fetch,oldFrame=globalThis.requestAnimationFrame,oldStorage=globalThis.sessionStorage;
  let payload;
  const next=h.advance(h.session.state,'I need reliable communication.',{reply:'I hear you.',userAction:'boundary',partnerAction:'listen',userEffect:'You stated a limit.',partnerEffect:'Alex listened.',alternative:'Agree a realistic plan.',outsideControl:'Alex decides what to do.'});
  globalThis.fetch=async(url,init)=>{payload=JSON.parse(init.body);return new Response(JSON.stringify({session:{...h.session,state:next}}));};
  globalThis.requestAnimationFrame=fn=>{fn();return 1;};globalThis.sessionStorage={setItem(){}};
  try {
    find(h.render(),'form').props.onSubmit({preventDefault(){}});
    assert.equal(h.button('Send response').props.disabled,true);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(payload,{action:'turn',id:h.session.id,expected:0,answer:'boundary'});
    assert(text(h.render()).includes('I hear you.'));
    assert(elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='answer').every(n=>!n.props.checked));
  } finally {globalThis.fetch=oldFetch;globalThis.requestAnimationFrame=oldFrame;globalThis.sessionStorage=oldStorage;}
});
test('early resolution shows a concise review, collapsed details and distinct speaker bubbles',async()=>{
  const h=harness();
  const firstReply='I can send a short check-in after work.';
  let state=h.advance(h.session.state,'I need a short check-in after work.',{reply:firstReply,userAction:'open',partnerAction:'compromise',userEffect:'You named a specific need.',partnerEffect:'Alex offered a realistic plan.',alternative:'Try the plan and review how it goes.',outsideControl:'Alex chooses whether to follow through.'});
  const user='That works for me. Talk later.';
  state=h.advance(state,user,{reply:'Good, talk later!',userAction:'close',partnerAction:'close',userEffect:'You accepted the plan.',partnerEffect:'Alex closed the conversation.',alternative:'Try the plan and review how it goes.',outsideControl:'Alex chooses whether to follow through.',signals:{userIntent:'goodbye',userEvidence:user,partnerIntent:'goodbye',partnerEvidence:'Good, talk later!',agreement:{userQuote:user,partnerQuote:firstReply,planQuote:'short check-in after work'}}});
  await h.action('Start practice',{session:{...h.session,state}});
  assert.equal(find(h.render(),'form'),undefined);
  assert(text(h.render()).includes('Constructive resolution'));
  assert(text(h.render()).includes('Your influence:'));assert(text(h.render()).includes('Takeaway:'));
  const details=elements(h.render()).filter(n=>n.type==='details');assert.equal(details.length,3);assert(details.every(n=>!n.props.open));
  const bubbles=elements(h.render()).filter(n=>typeof n.props?.className==='string'&&n.props.className.includes('message'));
  assert.equal(bubbles.filter(n=>n.props.className.includes('user')).length,2);
  assert.equal(bubbles.filter(n=>n.props.className.includes('partner')).length,3);
  assert(h.button('Delete and replay'));
});
test('a temporary pause finishes with a review and never a separation label',async()=>{
  const h=harness();const user='I need a break from this conversation. Let’s talk tomorrow.';
  const state=h.advance(h.session.state,user,{reply:'Okay. I need some space too.',userAction:'boundary',partnerAction:'close',userEffect:'You asked for a pause.',partnerEffect:'Alex respected that.',alternative:'Revisit the issue tomorrow.',outsideControl:'Alex still chooses whether to engage.',signals:{userIntent:'pause',userEvidence:user,partnerIntent:'continue',partnerEvidence:'',agreement:{userQuote:'',partnerQuote:'',planQuote:''}}});
  await h.action('Start practice',{session:{...h.session,state}});
  assert.equal(find(h.render(),'form'),undefined);assert(text(h.render()).includes('conversation is paused'));assert(!text(h.render()).includes('Healthy separation'));
});
test('quiz controls replace their texts and IDs when the saved conversation advances',async()=>{
  const h=harness();await h.action('Start practice',{session:h.session});
  const options=()=>elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='answer').map(n=>n.props.value);
  const labels=()=>elements(h.render()).filter(n=>n.type==='label'&&typeof n.props.className==='string'&&n.props.className.includes('choice')).map(n=>n.props.children[1]);
  const initial=options();
  const a={reply:'Work is still busy.',userAction:'open',partnerAction:'deflect',userEffect:'You asked a question.',partnerEffect:'Alex changed the subject.',alternative:'Restate the unanswered need.',outsideControl:'Alex chooses whether to answer.'};
  const first=h.advance(h.session.state,'Can we talk?',a);await h.action('Reload practice',{session:{...h.session,state:first}});
  const one=options(),oneTexts=labels();assert(one.every(value=>!initial.includes(value)));
  const second=h.advance(first,'I still need an answer.',a);await h.action('Reload practice',{session:{...h.session,state:second}});
  assert(options().every(value=>!one.includes(value)));assert(labels().every(value=>!oneTexts.includes(value)));
  assert(elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='answer').every(n=>!n.props.checked));
});
test('testing allowance is visible only when supplied by the development server',()=>{
  assert(text(harness().render()).includes('Up to three starts'));
  const development=text(harness({unlimitedStarts:true}).render());
  assert(development.includes('Development testing: practice starts are unlimited'));
  assert(development.includes('Twenty attempted turns'));assert(development.includes('shared API budget'));
  assert(!development.includes('Up to three starts'));
});
test('six scenarios are selectable, changing one resets consent and start sends the selection',async()=>{
  const h=harness();const cards=elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='scenario');assert.equal(cards.length,6);
  elements(h.render()).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});assert.equal(h.button('Start practice').props.disabled,false);
  cards.find(n=>n.props.value==='sharing-a-win').props.onChange();assert.equal(h.button('Start practice').props.disabled,true);assert(text(h.render()).includes('personal achievement'));
  await h.action('Start practice',{session:h.session});assert.equal(h.calls[0].scenario,'sharing-a-win');
});
test('deep-linked scenario previews and resumed sessions keep their own opening and choices',async()=>{
  const h=harness({initialScenario:'meeting-family'});assert(text(h.render()).includes('dinner'));assert(!text(h.render()).includes('several days of sparse replies'));
  const state={version:1,scenarioId:'dealing-with-an-ex',turns:[],climate:{trust:55,communication:45,tension:50,repair:50}};
  await h.action('Start practice',{session:{...h.session,state}});assert(text(h.render()).includes('My ex messaged about picking up a box'));
  assert(!text(h.render()).includes('I know I barely replied'));assert.equal(elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='scenario').length,0);
  const choices=elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='answer');assert(choices.every(n=>n.props.value.startsWith('dealing-with-an-ex:')));
  await h.action('End and delete practice',{deleted:true});assert(elements(h.render()).find(n=>n.type==='input'&&n.props.value==='dealing-with-an-ex').props.checked);
});
test('approved development allowance displays forty attempted turns and the two-dollar shared cap',()=>{
  const view=text(harness({unlimitedStarts:true,testingBudgetCents:200}).render());
  assert(view.includes('40 attempted turns'));assert(view.includes('$2.00'));assert(!view.includes('Twenty attempted turns'));
});
