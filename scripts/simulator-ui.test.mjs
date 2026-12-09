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
  const states=[],refs=[],calls=[],effects=[],storage=new Map();let cursor=0,refCursor=0;
  const mocks={react:{useState(value){const i=cursor++;if(!(i in states))states[i]=value;return [states[i],next=>{states[i]=typeof next==='function'?next(states[i]):next;}];},useRef(value){const i=refCursor++;if(!(i in refs))refs[i]={current:value};return refs[i];},useEffect(effect,deps){effects.push({effect,deps});}},};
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
  async function network(response,trigger) {
    const originalFetch=globalThis.fetch,originalFrame=globalThis.requestAnimationFrame,originalStorage=globalThis.sessionStorage;
    const responses=Array.isArray(response)?[...response]:[response];
    globalThis.fetch=async(url,init)=>{
      calls.push(JSON.parse(init.body));
      const item=responses.length>1?responses.shift():responses[0];
      if(item instanceof Error)throw item;
      const result=await (typeof item==='function'?item():item);
      return result instanceof Response?result:new Response(JSON.stringify(result));
    };
    globalThis.requestAnimationFrame=fn=>{fn();return 1;};globalThis.sessionStorage={setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
    try {trigger();await new Promise(resolve=>setImmediate(resolve));}
    finally{globalThis.fetch=originalFetch;globalThis.requestAnimationFrame=originalFrame;globalThis.sessionStorage=originalStorage;}
  }
  function setup(target=3) {
    render();
    const oldFrame=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=fn=>{fn();return 1;};
    try {while(states[0]!==target)button(states[0]<target?'Next':'Back').props.onClick();}
    finally {globalThis.requestAnimationFrame=oldFrame;}
  }
  const action=(label,response)=>{if(label==='Start conversation')setup();return network(response,()=>button(label).props.onClick());};
  const submit=response=>network(response,()=>find(render(),'form').props.onSubmit({preventDefault(){}}));

  return {render,button,action,submit,load,setup,runLastEffect:()=>effects.findLast(item=>item.deps?.length===2&&item.deps[1]==='turn')?.effect(),calls,session,advance:(state,user,a)=>advance(state,user,{signals:structuredClone(EMPTY_SIGNALS),...a}),storage};
}
test('setup shows one step at a time and requires consent before starting',()=>{
  const h=harness();assert(h.button('Next'));assert.equal(h.button('Start conversation'),undefined);
  assert(!text(h.render()).includes('OpenAI'));assert(!find(h.render(),'textarea'));
  h.setup(2);assert(text(h.render()).includes('Quiz:'));assert(text(h.render()).includes('Custom response:'));
  assert(!elements(h.render()).some(n=>n.props?.name==='scenario'));
  h.setup(3);assert.equal(h.button('Start conversation').props.disabled,true);
  assert(text(h.render()).includes('OpenAI'));assert(text(h.render()).includes('24 hours'));
  elements(h.render()).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});
  assert.equal(h.button('Start conversation').props.disabled,false);assert.equal(h.calls.length,0);
});
test('start sends explicit consent, displays opening, stores only opaque resume ID and supports deletion',async()=>{
  const h=harness();await h.action('Start conversation',{session:h.session});
  assert.deepEqual(h.calls[0],{action:'start',mode:'quiz',consent:true,scenario:'feeling-ignored'});
  assert.equal(find(h.render(),'meter').props.value,50);assert(text(h.render()).includes('I know I barely replied'));
  assert.equal([...h.storage.values()][0],h.session.id);
  assert(![...h.storage.values()].some(v=>v.includes('barely')));
  await h.action('End and delete conversation',{deleted:true});assert.equal(h.storage.size,0);h.setup();assert(h.button('Start conversation'));
});
test('custom mode renders bounded text input and preserves draft after failure and same-turn reload',async()=>{
  const h=harness();h.setup(2);elements(h.render()).find(n=>n.type==='input'&&n.props.value==='custom').props.onChange();
  await h.action('Start conversation',{session:{...h.session,mode:'custom'}});
  let textarea=find(h.render(),'textarea');assert.equal(textarea.props.maxLength,1200);textarea.props.onChange({target:{value:'I need reliable contact.'}});
  await h.action('Check for Alex’s reply',Error('Connection lost'));
  assert.equal(find(h.render(),'textarea').props.value,'I need reliable contact.');assert.equal(find(h.render(),'textarea').props.disabled,true);
  await h.action('Check for Alex’s reply',{session:{...h.session,mode:'custom'}});
  assert.equal(find(h.render(),'textarea').props.value,'I need reliable contact.');assert.equal(find(h.render(),'textarea').props.disabled,false);
});
test('five-turn completion shows review with both contributions, alternatives and replay',async()=>{
  const h=harness();let state=h.session.state;
  for(let i=0;i<5;i++)state=h.advance(state,'I need to be heard.',{reply:'I hear you.',userAction:'boundary',partnerAction:'listen',userEffect:'You named a need.',partnerEffect:'Alex listened.',alternative:'Agree a contact plan.',outsideControl:'Alex chooses follow-through.'});
  await h.action('Start conversation',{session:{...h.session,state}});
  assert.equal(find(h.render(),'form'),undefined);assert.equal(elements(h.render()).filter(n=>n.type==='details').length,8);
  for(const label of ['Your influence:','Alex’s contribution:','Outside your control:','Other possible outcomes'])assert(text(h.render()).includes(label));
  assert(h.button('Delete and try again'));
  await h.action('Delete and try again',{deleted:true});h.setup();assert(h.button('Start conversation'));assert.equal(h.button('Start conversation').props.disabled,true);
});
test('quiz submission sends selected action and expected turn, then renders the saved reply',async()=>{
  const h=harness();await h.action('Start conversation',{session:h.session});
  elements(h.render()).find(n=>n.type==='input'&&n.props.value==='boundary').props.onChange();
  assert.equal(h.button('Send to Alex').props.disabled,false);
  const oldFetch=globalThis.fetch,oldFrame=globalThis.requestAnimationFrame,oldStorage=globalThis.sessionStorage;
  let payload;
  const next=h.advance(h.session.state,'I need reliable communication.',{reply:'I hear you.',userAction:'boundary',partnerAction:'listen',userEffect:'You stated a limit.',partnerEffect:'Alex listened.',alternative:'Agree a realistic plan.',outsideControl:'Alex decides what to do.'});
  globalThis.fetch=async(url,init)=>{payload=JSON.parse(init.body);return new Response(JSON.stringify({session:{...h.session,state:next}}));};
  globalThis.requestAnimationFrame=fn=>{fn();return 1;};globalThis.sessionStorage={setItem(){}};
  try {
    find(h.render(),'form').props.onSubmit({preventDefault(){}});
    assert.equal(h.button('Send to Alex').props.disabled,true);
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
  await h.action('Start conversation',{session:{...h.session,state}});
  assert.equal(find(h.render(),'form'),undefined);
  assert(text(h.render()).includes('Constructive resolution'));
  assert(text(h.render()).includes('Your influence:'));assert(text(h.render()).includes('Takeaway:'));
  const details=elements(h.render()).filter(n=>n.type==='details');assert.equal(details.length,5);assert(details.every(n=>!n.props.open));
  const bubbles=elements(h.render()).filter(n=>typeof n.props?.className==='string'&&n.props.className.includes('message'));
  assert.equal(bubbles.filter(n=>n.props.className.includes('user')).length,2);
  assert.equal(bubbles.filter(n=>n.props.className.includes('partner')).length,3);
  assert(h.button('Delete and try again'));
});
test('a temporary pause finishes with a review and never a separation label',async()=>{
  const h=harness();const user='I need a break from this conversation. Let’s talk tomorrow.';
  const state=h.advance(h.session.state,user,{reply:'Okay. I need some space too.',userAction:'boundary',partnerAction:'close',userEffect:'You asked for a pause.',partnerEffect:'Alex respected that.',alternative:'Revisit the issue tomorrow.',outsideControl:'Alex still chooses whether to engage.',signals:{userIntent:'pause',userEvidence:user,partnerIntent:'continue',partnerEvidence:'',agreement:{userQuote:'',partnerQuote:'',planQuote:''}}});
  await h.action('Start conversation',{session:{...h.session,state}});
  assert.equal(find(h.render(),'form'),undefined);assert(text(h.render()).includes('conversation is paused'));assert(!text(h.render()).includes('Healthy separation'));
});
test('quiz controls replace their texts and IDs when the saved conversation advances',async()=>{
  const h=harness();await h.action('Start conversation',{session:h.session});
  const options=()=>elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='answer').map(n=>n.props.value);
  const labels=()=>elements(h.render()).filter(n=>n.type==='label'&&typeof n.props.className==='string'&&n.props.className.includes('choice')).map(n=>n.props.children[1]);
  const initial=options();
  const a={reply:'Work is still busy.',userAction:'open',partnerAction:'deflect',userEffect:'You asked a question.',partnerEffect:'Alex changed the subject.',alternative:'Restate the unanswered need.',outsideControl:'Alex chooses whether to answer.'};
  const first=h.advance(h.session.state,'Can we talk?',a);await h.action('Check for Alex’s reply',{session:{...h.session,state:first}});
  const one=options(),oneTexts=labels();assert(one.every(value=>!initial.includes(value)));
  const second=h.advance(first,'I still need an answer.',a);await h.action('Check for Alex’s reply',{session:{...h.session,state:second}});
  assert(options().every(value=>!one.includes(value)));assert(labels().every(value=>!oneTexts.includes(value)));
  assert(elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='answer').every(n=>!n.props.checked));
});
test('testing allowance is visible only when supplied by the development server',()=>{
  const production=harness();production.setup();assert(text(production.render()).includes('Up to three starts'));
  const dev=harness({unlimitedStarts:true});dev.setup();const development=text(dev.render());
  assert(development.includes('Development testing: practice starts are unlimited'));
  assert(development.includes('Twenty attempted turns'));assert(development.includes('shared API budget'));
  assert(!development.includes('Up to three starts'));
});
test('six scenarios are selectable, changing one resets consent and start sends the selection',async()=>{
  const h=harness();const cards=elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='scenario');assert.equal(cards.length,6);
  h.setup();elements(h.render()).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});assert.equal(h.button('Start conversation').props.disabled,false);
  h.setup(1);cards.find(n=>n.props.value==='sharing-a-win').props.onChange();h.setup();assert.equal(h.button('Start conversation').props.disabled,true);assert(text(h.render()).includes('personal achievement'));
  await h.action('Start conversation',{session:h.session});assert.equal(h.calls[0].scenario,'sharing-a-win');
});
test('deep-linked scenario previews and resumed sessions keep their own opening and choices',async()=>{
  const h=harness({initialScenario:'meeting-family'});h.setup();assert(text(h.render()).includes('dinner'));assert(!text(h.render()).includes('several days of sparse replies'));
  const state={version:1,scenarioId:'dealing-with-an-ex',turns:[],climate:{trust:55,communication:45,tension:50,repair:50}};
  await h.action('Start conversation',{session:{...h.session,state}});assert(text(h.render()).includes('My ex messaged about picking up a box'));
  assert(!text(h.render()).includes('I know I barely replied'));assert.equal(elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='scenario').length,0);
  const choices=elements(h.render()).filter(n=>n.type==='input'&&n.props.name==='answer');assert(choices.every(n=>n.props.value.startsWith('dealing-with-an-ex:')));
  await h.action('End and delete conversation',{deleted:true});assert(elements(h.render()).find(n=>n.type==='input'&&n.props.value==='dealing-with-an-ex').props.checked);
});
test('approved development allowance displays forty attempted turns and the two-dollar shared cap',()=>{
  const h=harness({unlimitedStarts:true,testingBudgetCents:200});h.setup();const view=text(h.render());
  assert(view.includes('40 attempted turns'));assert(view.includes('$2.00'));assert(!view.includes('Twenty attempted turns'));
});

test('a reminder retrieves a saved reply without generating another turn',async()=>{
  const h=harness();await h.action('Start conversation',{session:h.session});
  elements(h.render()).find(n=>n.type==='input'&&n.props.value==='boundary').props.onChange();
  await h.submit(Error('PRIVATE_NETWORK'));
  assert(text(h.render()).includes('Send a reminder'));
  assert(!text(h.render()).includes('PRIVATE_NETWORK'));assert(!text(h.render()).includes('Reload practice'));
  const next=h.advance(h.session.state,'I need reliable contact.',{reply:'I hear you.',userAction:'boundary',partnerAction:'listen',userEffect:'You stated a limit.',partnerEffect:'Alex listened.',alternative:'Agree a realistic plan.',outsideControl:'Alex decides what to do.'});
  const before=h.calls.length;
  await h.action('Send a reminder',{session:{...h.session,state:next},pending:false});
  assert.deepEqual(h.calls.slice(before),[{action:'load',id:h.session.id}]);
  assert(!h.button('Send a reminder'));assert(text(h.render()).includes('I hear you.'));
  assert(!elements(h.render()).some(n=>n.props?.role==='alert'));
});

test('a reminder waits for an active lease and retries only an inactive unchanged turn',async()=>{
  const h=harness();await h.action('Start conversation',{session:h.session});
  elements(h.render()).find(n=>n.type==='input'&&n.props.value==='open').props.onChange();
  await h.submit(new Response(JSON.stringify({error:'PRIVATE_VALIDATION_DETAIL'}),{status:503}));
  const original=h.calls.at(-1),before=h.calls.length;
  await h.action('Send a reminder',{session:h.session,pending:true});
  assert.equal(h.calls.length,before+1);assert.equal(h.calls.at(-1).action,'load');
  assert(text(h.render()).includes('Alex is still thinking'));
  assert(!text(h.render()).includes('PRIVATE_VALIDATION_DETAIL'));
  const next=h.advance(h.session.state,'Can we talk?',{reply:'I hear you.',userAction:'open',partnerAction:'listen',userEffect:'You asked to talk.',partnerEffect:'Alex listened.',alternative:'Agree a realistic plan.',outsideControl:'Alex decides what to do.'});
  const retryStart=h.calls.length;
  await h.action('Send a reminder',[{session:h.session,pending:false},{session:{...h.session,state:next}}]);
  assert.deepEqual(h.calls.slice(retryStart),[{action:'load',id:h.session.id},original]);
  assert.equal(h.calls.filter(c=>c.action==='turn').length,2);
  assert(!h.button('Send a reminder'));
});

test('custom response stays visible on failure and reminder connection loss',async()=>{
  const h=harness();await h.action('Start conversation',{session:{...h.session,mode:'custom'}});
  find(h.render(),'textarea').props.onChange({target:{value:'I need time to myself tonight.'}});
  await h.submit(Error('PRIVATE'));
  assert(text(h.render()).includes('I need time to myself tonight.'));
  await h.action('Send a reminder',Error('PRIVATE'));
  assert(text(h.render()).includes('We couldn’t reconnect'));
  assert.equal(find(h.render(),'textarea').props.value,'I need time to myself tonight.');
  assert.equal(find(h.render(),'textarea').props.disabled,true);
  assert.equal(h.calls.filter(c=>c.action==='turn').length,1);
});

test('reminder decisions fail closed for unknown leases and local requests; copy hides technical details',()=>{
  const h=harness();const {reminderDecision,experienceError}=h.load('lib/simulator/experience.ts');
  const turn={action:'turn',id:h.session.id,expected:0,answer:'open'};
  assert.equal(reminderDecision(h.session,turn,true,false),'waiting');
  assert.equal(reminderDecision(h.session,turn,undefined,false),'waiting');
  assert.equal(reminderDecision(h.session,turn,false,true),'waiting');
  assert.equal(reminderDecision(h.session,turn,false,false),'retry');
  assert.throws(()=>reminderDecision({...h.session,id:'other'},turn,false,false));
  for(const action of ['start','turn','load','delete']) {
    assert(!experienceError(503,'PRIVATE_API_KEY_AND_DIALOGUE',action).includes('PRIVATE'));
    assert(!experienceError(503,'Ungrounded agreement; Reload practice',action).includes('Reload'));
  }
  assert(experienceError(401,null,'turn').includes('sign in'));
  assert(experienceError(429,'three seconds','turn').includes('few seconds'));
  assert(experienceError(429,'shared daily allowance','turn').includes('00:00 UTC'));
  assert(experienceError(404,null,'load').includes('no longer available'));
});

test('slow replies offer a reminder; double clicks and a late original failure cannot duplicate or undo recovery',async()=>{
  const h=harness();await h.action('Start conversation',{session:h.session});
  elements(h.render()).find(n=>n.type==='input'&&n.props.value==='open').props.onChange();
  const next=h.advance(h.session.state,'Can we talk?',{reply:'I hear you.',userAction:'open',partnerAction:'listen',userEffect:'You asked to talk.',partnerEffect:'Alex listened.',alternative:'Agree a realistic plan.',outsideControl:'Alex decides what to do.'});
  const oldFetch=globalThis.fetch,oldFrame=globalThis.requestAnimationFrame,oldStorage=globalThis.sessionStorage,oldTimeout=globalThis.setTimeout;
  let rejectOriginal;const original=new Promise((resolve,reject)=>{rejectOriginal=reject;});const calls=[];
  globalThis.fetch=async(url,init)=>{
    const body=JSON.parse(init.body);calls.push(body);
    if(body.action==='turn')return original;
    return new Response(JSON.stringify({session:{...h.session,state:next},pending:false}));
  };
  globalThis.requestAnimationFrame=fn=>{fn();return 1;};globalThis.sessionStorage={setItem(){}};
  try {
    const submit=()=>find(h.render(),'form').props.onSubmit({preventDefault(){}});
    submit();submit();assert.equal(calls.length,1);
    assert(text(h.render()).includes('Alex is thinking…'));
    globalThis.setTimeout=(fn,delay)=>{assert.equal(delay,8000);fn();return 1;};
    h.runLastEffect();globalThis.setTimeout=oldTimeout;
    assert(text(h.render()).includes('Alex is taking a little longer'));
    const reminder=h.button('Send a reminder');reminder.props.onClick();reminder.props.onClick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.filter(c=>c.action==='load').length,1);
    assert.equal(calls.filter(c=>c.action==='turn').length,1);
    assert(!h.button('Send a reminder'));
    rejectOriginal(Error('PRIVATE_LATE_NETWORK_ERROR'));
    await new Promise(resolve=>setImmediate(resolve));
    assert(text(h.render()).includes('I hear you.'));
    assert(!elements(h.render()).some(n=>n.props?.role==='alert'));
    assert.equal(h.button('Send to Alex').props.disabled,true); // New choice is needed.
  } finally {globalThis.fetch=oldFetch;globalThis.requestAnimationFrame=oldFrame;globalThis.sessionStorage=oldStorage;globalThis.setTimeout=oldTimeout;}
});

test('a stale reminder snapshot cannot resend after the original reply has arrived',async()=>{
  const h=harness();await h.action('Start conversation',{session:h.session});
  elements(h.render()).find(n=>n.type==='input'&&n.props.value==='open').props.onChange();
  const next=h.advance(h.session.state,'Can we talk?',{reply:'I hear you.',userAction:'open',partnerAction:'listen',userEffect:'You asked to talk.',partnerEffect:'Alex listened.',alternative:'Agree a realistic plan.',outsideControl:'Alex decides what to do.'});
  const oldFetch=globalThis.fetch,oldFrame=globalThis.requestAnimationFrame,oldStorage=globalThis.sessionStorage,oldTimeout=globalThis.setTimeout;
  let resolveOriginal,resolveLoad;const original=new Promise(resolve=>{resolveOriginal=resolve;});const loaded=new Promise(resolve=>{resolveLoad=resolve;});const calls=[];
  globalThis.fetch=async(url,init)=>{const body=JSON.parse(init.body);calls.push(body);return body.action==='turn'?original:loaded;};
  globalThis.requestAnimationFrame=fn=>{fn();return 1;};globalThis.sessionStorage={setItem(){}};
  try {
    find(h.render(),'form').props.onSubmit({preventDefault(){}});
    h.render();globalThis.setTimeout=fn=>{fn();return 1;};h.runLastEffect();globalThis.setTimeout=oldTimeout;
    h.button('Send a reminder').props.onClick();
    resolveOriginal(new Response(JSON.stringify({session:{...h.session,state:next}})));
    await new Promise(resolve=>setImmediate(resolve));
    resolveLoad(new Response(JSON.stringify({session:h.session,pending:false})));
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(calls.map(c=>c.action),['turn','load']);
    assert(text(h.render()).includes('I hear you.'));assert(!h.button('Send a reminder'));
    assert(!elements(h.render()).some(n=>n.props?.role==='alert'));
  } finally {globalThis.fetch=oldFetch;globalThis.requestAnimationFrame=oldFrame;globalThis.sessionStorage=oldStorage;globalThis.setTimeout=oldTimeout;}
});

test('conversation comes before climate and recovery messages stay in the message area',async()=>{
  const h=harness();await h.action('Start conversation',{session:h.session});
  let tree=h.render();const sections=elements(tree).filter(n=>n.type==='section');
  assert.equal(sections[0].props['aria-label'],'Conversation');
  assert.equal(sections[1].props['aria-labelledby'],'climate-title');
  assert(!text(tree).includes('Ready to meet Alex?'));
  elements(tree).find(n=>n.type==='input'&&n.props.value==='open').props.onChange();
  await h.submit(Error('PRIVATE'));
  tree=h.render();const chat=elements(tree).find(n=>n.props?.['aria-label']==='Messages with Alex');
  assert(text(chat).includes('Send a reminder'));
  assert.equal(elements(chat).filter(n=>n.props?.role==='alert').length,1);
  assert.equal(elements(tree).filter(n=>n.props?.role==='alert').length,1);
  assert.equal(elements(tree).filter(n=>n.props?.['aria-label']==='Conversation updates').length,1);
  assert(!text(chat).includes('What would you say next?'));
});

test('climate copy explains calm, strain and change without unexplained signed scores',()=>{
  const h=harness();const {climateCopy,tensionChangeCopy}=h.load('lib/simulator/experience.ts');
  assert.equal(climateCopy('tension',0).level,'The conversation feels calm');
  assert.equal(climateCopy('tension',50).level,'There is some strain');
  assert.equal(climateCopy('tension',100).level,'The conversation feels tense');
  assert.equal(tensionChangeCopy(0),'Tension stayed about the same.');
  assert.equal(tensionChangeCopy(-5),'Tension eased. The conversation became calmer.');
  assert.equal(tensionChangeCopy(5),'Tension rose. The conversation became more strained.');
  for(const key of ['trust','communication','tension','repair']) {
    const copy=climateCopy(key,50);assert(copy.title&&copy.meaning&&copy.level);
  }
});

test('setup keeps the selected mode when going back and puts privacy detail on the final step',()=>{
  const h=harness();assert.equal(elements(h.render()).filter(n=>n.type==='details').length,0);
  h.setup(2);elements(h.render()).find(n=>n.type==='input'&&n.props.value==='custom').props.onChange();
  h.setup(3);assert(text(h.render()).includes('Use your own words'));
  const detail=elements(h.render()).find(n=>n.type==='details'&&text(n).includes('Privacy and daily limits'));
  assert(detail&&!detail.props.open);
  h.setup(2);assert(elements(h.render()).find(n=>n.type==='input'&&n.props.value==='custom').props.checked);
  assert.equal(h.calls.length,0);
});
