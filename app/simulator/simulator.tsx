'use client';
import { useEffect, useRef, useState } from 'react';
import { choicesFor, PROFILE, type Mode, type Session } from '@/lib/simulator/contracts';
import { SCENARIOS, DEFAULT_SCENARIO, getScenario, type ScenarioId } from '@/lib/simulator/scenarios';
import { climateCopy, tensionChangeCopy, experienceError, reminderDecision, type PendingTurn } from '@/lib/simulator/experience';
import type { Input } from '@/lib/simulator/input';
import { climateLabels, completion, review } from '@/lib/simulator/engine';
import styles from './simulator.module.css';
class ExperienceFailure extends Error {}
const STORAGE_KEY = 'bus-simulator-session-v1';
export function Simulator({ unlimitedStarts = false, initialScenario = DEFAULT_SCENARIO, testingBudgetCents }: { unlimitedStarts?: boolean; initialScenario?: ScenarioId; testingBudgetCents?: number } = {}) {
  const [step, setStep] = useState(1);
  const [selectedScenario, setSelectedScenario] = useState<ScenarioId>(initialScenario);
  const [mode, setMode] = useState<Mode>('quiz');
  const [consent, setConsent] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recover, setRecover] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState<PendingTurn | null>(null);
  const [notice, setNotice] = useState('');
  const [operation, setOperation] = useState<Input['action'] | null>(null);
  const pendingTurn = useRef<PendingTurn | null>(null);
  const reminderInFlight = useRef(false);
  const confirmedSession = useRef<Session | null>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const latestRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => { try { setSavedId(sessionStorage.getItem(STORAGE_KEY)); } catch { /* Optional resume pointer only. */ } });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!busy || operation !== 'turn') return;
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [busy, operation]);
  function receiveSession(saved: Session) {
    const current = confirmedSession.current;
    if (current?.id === saved.id && current.state.turns.length > saved.state.turns.length) return;
    confirmedSession.current = saved;
    setSession(saved);
    setSelectedScenario(getScenario(saved.state.scenarioId).id);
    if (pendingTurn.current && saved.id === pendingTurn.current.id && saved.state.turns.length > pendingTurn.current.expected) { pendingTurn.current = null; setPending(null); }
    if (!current || current.id !== saved.id || current.state.turns.length !== saved.state.turns.length) setAnswer('');
    setRecover(false); setError(''); setNotice(''); setSavedId(saved.id);
    try { sessionStorage.setItem(STORAGE_KEY, saved.id); } catch { /* Opaque resume pointer only. */ }
    if (!current || current.id !== saved.id) requestAnimationFrame(() => resultRef.current?.focus());
  }
  async function post(payload: Input) {
    const response = await fetch('/api/simulator', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok) throw new ExperienceFailure(experienceError(response.status, data.error, payload.action));
    return data;
  }
  async function request(payload: Input) {
    if (inFlight.current) return;
    inFlight.current = true;
    if (payload.action === 'turn') { pendingTurn.current = payload; setPending(payload); }
    setBusy(true); setSlow(false); setOperation(payload.action); setError(''); setNotice('');
    try {
      const data = await post(payload);
      if (data.session) receiveSession(data.session);
      if (data.deleted) {
        confirmedSession.current = null; pendingTurn.current = null; setPending(null);
        setSession(null); setStep(1); setSavedId(null); setConsent(false); setAnswer(''); setRecover(false);
        try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Optional pointer. */ }
      }
    } catch (e) {
      // A reminder may already have confirmed a saved reply while the original
      // request was waiting for its HTTP response. Do not undo that recovery.
      if (payload.action !== 'turn' || confirmedSession.current?.id !== payload.id || confirmedSession.current.state.turns.length <= payload.expected) {
        setError(e instanceof ExperienceFailure ? e.message : experienceError(undefined, null, payload.action));
        setRecover(true);
      }
    } finally { inFlight.current = false; setBusy(false); setSlow(false); setOperation(null); }
  }
  async function remind() {
    const turn = pendingTurn.current;
    if (!turn || reminderInFlight.current) return;
    reminderInFlight.current = true; setChecking(true); setError('');
    try {
      const data = await post({ action: 'load', id: turn.id });
      // The original request may finish while this read is in transit. Its
      // confirmed reply takes precedence over an older load snapshot.
      if (pendingTurn.current !== turn) return;
      const decision = reminderDecision(data.session, turn, data.pending, inFlight.current);
      if (decision === 'received') receiveSession(data.session);
      else if (decision === 'waiting') {
        setNotice('Alex is still thinking. Your response is here; give him a little more time.');
      } else await request(turn);
    } catch (e) {
      if (pendingTurn.current === turn) {
        setError(e instanceof ExperienceFailure ? e.message : 'We couldn’t reconnect. Your response is still here. Please try again.');
        setRecover(true);
      }
    } finally { reminderInFlight.current = false; setChecking(false); }
  }
  const dailyTurnLimit = testingBudgetCents === undefined ? 20 : Math.floor(testingBudgetCents / 5);
  const testingNotice = `Development testing: practice starts are unlimited. ${dailyTurnLimit === 20 ? 'Twenty' : dailyTurnLimit} attempted turns per UTC day and the shared API budget${testingBudgetCents === undefined ? '' : ` of $${(testingBudgetCents / 100).toFixed(2)}`} still apply.`;
  const scenario = getScenario(session ? session.state.scenarioId : selectedScenario);
  const learning = session && completion(session.state) ? review(session.state) : null;
  const currentChoices = session ? choicesFor(session.state) : [];
  const validAnswer = session?.mode === 'quiz' ? currentChoices.some(choice => choice.id === answer) : !!answer.trim();
  const feedback = error || (checking ? 'Checking for Alex’s reply…' : notice) || (busy ? operation === 'turn' ? slow ? 'Alex is taking a little longer to respond…' : 'Alex is thinking…' : operation === 'delete' ? 'Deleting your conversation…' : operation === 'load' ? 'Finding your conversation…' : 'Getting your conversation ready…' : '');
  useEffect(() => {
    latestRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [session?.state.turns.length, pending, feedback]);
  const status = <div className={styles.feedback} aria-label="Conversation updates">
    {feedback && <p className={error ? styles.error : styles.help} role={error ? 'alert' : 'status'}>{feedback}</p>}
    {pending && (slow || recover || notice) && <div className={styles.actions}><button type="button" disabled={checking} onClick={remind}>{checking ? 'Checking for Alex’s reply…' : 'Send a reminder'}</button></div>}
  </div>;
  return <div className={styles.layout}>
    {!session ? <div className={styles.setup}>
      <nav className={styles.steps} aria-label="Set up your conversation">
        <p className="eyebrow">Before you begin</p>
        <ol>{['Choose a situation', 'Choose how to reply', 'Ready to begin'].map((label, i) => <li key={label} aria-current={step === i + 1 ? 'step' : undefined}><span>{i + 1}</span>{label}</li>)}</ol>
        <p className={styles.help}>One short conversation. Room to try something new.</p>
        {savedId && <div className={styles.actions}><button disabled={busy || checking} onClick={() => request({ action: 'load', id: savedId })}>Continue your last conversation</button><button disabled={busy || checking} onClick={() => request({ action: 'delete', id: savedId })}>Delete your last conversation</button></div>}
      </nav>
      <section className={styles.panel} aria-labelledby="setup-title">
        <p className="eyebrow">Step {step} of 3</p>
        <h2 id="setup-title" tabIndex={-1} ref={resultRef}>{step === 1 ? 'What would you like to practise?' : step === 2 ? 'How would you like to reply?' : 'Ready to meet Alex?'}</h2>
        {step === 1 && <>
          <p>Pick one situation. You can try the others later.</p>
          <fieldset className={styles.scenarios} disabled={busy || checking}><legend>Choose a conversation</legend>
            {SCENARIOS.map(item => <label className={styles.scenarioChoice} key={item.id}>
              <input type="radio" name="scenario" value={item.id} checked={selectedScenario === item.id} onChange={() => { setSelectedScenario(item.id); setConsent(false); setAnswer(''); setError(''); }} />
              <span><strong>{item.title}</strong><small>{item.description}</small></span>
            </label>)}
          </fieldset>
        </>}
        {step === 2 && <>
          <p className={styles.help}>{scenario.title}</p>
          <fieldset className={styles.choices} disabled={busy || checking}><legend>Choose what works for you</legend>
            <label className={styles.choice}><input type="radio" name="mode" value="quiz" checked={mode === 'quiz'} onChange={() => { setMode('quiz'); setConsent(false); }} /><span><strong>Quiz: choose a response</strong><br />Pick what you would really say or do.</span></label>
            <label className={styles.choice}><input type="radio" name="mode" value="custom" checked={mode === 'custom'} onChange={() => { setMode('custom'); setConsent(false); }} /><span><strong>Custom response: use your own words</strong><br />Write what you would say to Alex.</span></label>
          </fieldset>
          <p>There is no perfect answer. You and Alex both shape what happens.</p>
        </>}
        {step === 3 && <>
          <p><strong>{scenario.title}</strong> · {mode === 'quiz' ? 'Choose a response' : 'Use your own words'}</p>
          <p>{scenario.situation}</p>
          <p>Alex is a fictional AI partner. You can exchange up to five replies. You may finish sooner if you work things out or need to stop.</p>
          <details className={styles.review}><summary>More about Alex</summary><p>{PROFILE.description}</p><p>{scenario.goal}</p></details>
          <p>OpenAI uses this conversation to write Alex’s replies and your feedback. BUS saves it privately for up to 24 hours. You can delete it at any time. Please leave out real names and contact details.</p>
          <details className={styles.review}><summary>Privacy and daily limits</summary>
            <p>This is practice, not therapy or a prediction about your relationship. Your account email, journal and check-ins are not sent to OpenAI. OpenAI’s API data retention policies apply.</p>
            <p>Expired conversations are removed when someone next starts a practice. We keep a record of attempts, without conversation text, to manage daily limits. {unlimitedStarts ? testingNotice : `Up to three starts and ${dailyTurnLimit} attempted turns per UTC day, subject to the shared budget.`} An attempt can count even if a reply does not arrive. A reminder checks for a saved reply first. If a new reply is needed, that counts as another attempt.</p>
          </details>
          <div className={styles.fields}><label><input type="checkbox" checked={consent} disabled={busy || checking} onChange={e => setConsent(e.target.checked)} />I agree to OpenAI using this conversation and BUS saving it as described above.</label></div>
        </>}
        <div className={styles.actions}>
          {step > 1 && <button disabled={busy || checking} onClick={() => { setStep(step - 1); setError(''); requestAnimationFrame(() => resultRef.current?.focus()); }}>Back</button>}
          {step < 3 ? <button disabled={busy || checking} onClick={() => { setStep(step + 1); requestAnimationFrame(() => resultRef.current?.focus()); }}>Next</button> : <button disabled={busy || checking || !consent} onClick={() => request({ action: 'start', mode, consent: true, scenario: selectedScenario })}>Start conversation</button>}
        </div>
        {status}
      </section>
    </div> : <>
      <section className={styles.panel} aria-label="Conversation">
        <header><p className="eyebrow">{scenario.title}</p><h2 tabIndex={-1} ref={resultRef}>{learning ? 'Your conversation with Alex' : `You and Alex · reply ${session.state.turns.length + 1} of 5`}</h2></header>
        <details className={styles.context}><summary>A quick reminder of the situation</summary><p>{scenario.situation}</p><p>Alex is a fictional AI partner. You can stop at any time.</p></details>
        <div className={styles.chat} role="region" aria-label="Messages with Alex" tabIndex={0}>
          <ol className={styles.transcript}>
            <li className={`${styles.message} ${styles.partner}`}><strong>Alex</strong><p>{scenario.opening}</p></li>
            {session.state.turns.map((t, i) => <li key={i}><div className={`${styles.message} ${styles.user}`}><strong>You</strong><p>{t.user}</p></div><div className={`${styles.message} ${styles.partner}`}><strong>Alex</strong><p>{t.reply}</p></div></li>)}
            {pending && <li><div className={`${styles.message} ${styles.user}`}><strong>You</strong><p>{session.mode === 'quiz' ? currentChoices.find(choice => choice.id === pending?.answer)?.text : pending.answer}</p><small>Waiting for Alex’s reply</small></div></li>}
          </ol>
          <div ref={latestRef}>{status}</div>
        </div>
        {!learning && <form className={styles.composer} onSubmit={e => { e.preventDefault(); if (!validAnswer) return; request({ action: 'turn', id: session.id, expected: session.state.turns.length, answer }); }}>
          {session.mode === 'quiz' ? <fieldset className={styles.choices} disabled={busy || checking || recover}><legend>What would you say next?</legend>{currentChoices.map(c => <label className={styles.choice} key={c.id}><input type="radio" name="answer" value={c.id} checked={answer === c.id} onChange={() => setAnswer(c.id)} />{c.text}</label>)}</fieldset> : <label className={styles.fields}>What would you say to Alex?<textarea className={styles.textarea} maxLength={1200} required disabled={busy || checking || recover} value={answer} onChange={e => setAnswer(e.target.value)} /><span className={styles.help}>{answer.length}/1,200 characters. Use made-up details.</span></label>}
          <div className={styles.actions}><button disabled={busy || checking || recover || !validAnswer} type="submit">Send to Alex</button></div>
        </form>}
      </section>
      <section className={styles.panel} aria-labelledby="climate-title">
        <h2 id="climate-title">{learning ? 'How things ended' : 'How things feel between you'}</h2>
        <p className={styles.help}>These clues describe this practice conversation. They are not a score of you. Both people affect them.</p>
        {session.state.turns.length > 0 && <p>{tensionChangeCopy(session.state.climate.tension - (session.state.turns.at(-2)?.climate.tension ?? scenario.initialClimate.tension))} <span className={styles.help}>Since your last exchange.</span></p>}
        <div className={styles.climate}>{climateLabels(session.state.climate).map(({ key, value }) => {
          const copy = climateCopy(key, value);
          return <div className={styles.climateCard} key={key}><strong>{copy.title}</strong><p>{copy.level}</p><meter min={0} max={100} value={value} aria-label={copy.title} aria-valuetext={copy.level} /><small>{copy.meaning}</small></div>;
        })}</div>
        {session.state.turns.at(-1) && <details className={styles.review}><summary>What changed after the last reply?</summary><p><strong>You:</strong> {session.state.turns.at(-1)!.userEffect}</p><p><strong>Alex:</strong> {session.state.turns.at(-1)!.partnerEffect}</p></details>}
      </section>
      {learning && learning.summary && <section className={styles.panel} aria-labelledby="learning-title">
        <p className="eyebrow">Conversation complete</p><h2 id="learning-title">{learning.outcome}</h2>
        <p>{learning.completion?.description}</p>
        <p>{tensionChangeCopy(learning.summary.tensionChange)} <span className={styles.help}>From the start of this conversation.</span></p>
        <p><strong>Your influence:</strong> {learning.summary.user}</p>
        <p><strong>Alex’s contribution:</strong> {learning.summary.partner}</p>
        <p><strong>Outside your control:</strong> {learning.summary.outsideControl}</p>
        <p><strong>Takeaway:</strong> {learning.summary.nextStep}</p>
        <h3 className={styles.review}>Look back at each reply</h3>
        {learning.turns.map(t => <details className={styles.review} key={t.turn}>
          <summary>Reply {t.turn} · {tensionChangeCopy(t.tensionChange)}</summary>
          <p><strong>Your influence:</strong> {t.user}</p><p><strong>Alex’s contribution:</strong> {t.partner}</p>
          {t.alternative && <p><strong>Another option:</strong> {t.alternative}</p>}
          <p><strong>Outside your control:</strong> {t.outsideControl}</p>
        </details>)}
        <details className={styles.review}><summary>Other possible outcomes</summary><p>{learning.alternatives}</p></details>
        <p className={styles.help}>Try another response if you want to explore a different path. You do not have to give up your needs to make things work.</p>
      </section>}
      <div className={styles.actions}>{!pending && !learning && <button disabled={busy || checking} onClick={() => request({ action: 'load', id: session.id })}>Check for Alex’s reply</button>}<button disabled={busy || checking} onClick={() => request({ action: 'delete', id: session.id })}>{learning ? 'Delete and try again' : 'End and delete conversation'}</button></div>
    </>}
  </div>;
}
