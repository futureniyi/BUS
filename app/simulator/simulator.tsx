'use client';
import { useEffect, useRef, useState } from 'react';
import { choicesFor, PROFILE, type Mode, type Session } from '@/lib/simulator/contracts';
import { SCENARIOS, DEFAULT_SCENARIO, getScenario, type ScenarioId } from '@/lib/simulator/scenarios';
import type { Input } from '@/lib/simulator/input';
import { climateLabels, completion, review } from '@/lib/simulator/engine';
import styles from './simulator.module.css';
const STORAGE_KEY = 'bus-simulator-session-v1';
export function Simulator({ unlimitedStarts = false, initialScenario = DEFAULT_SCENARIO, testingBudgetCents }: { unlimitedStarts?: boolean; initialScenario?: ScenarioId; testingBudgetCents?: number } = {}) {
  const [selectedScenario, setSelectedScenario] = useState<ScenarioId>(initialScenario);
  const [mode, setMode] = useState<Mode>('quiz');
  const [consent, setConsent] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recover, setRecover] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => { try { setSavedId(sessionStorage.getItem(STORAGE_KEY)); } catch { /* Optional resume pointer only. */ } });
    return () => cancelAnimationFrame(frame);
  }, []);
  async function request(payload: Input) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/simulator', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Could not continue this practice.');
      if (data.session) {
        setSession(data.session);
        setSelectedScenario(getScenario(data.session.state.scenarioId).id);
        if (payload.action !== 'load' || session?.state.turns.length !== data.session.state.turns.length) setAnswer('');
        setRecover(false); setSavedId(data.session.id);
        try { sessionStorage.setItem(STORAGE_KEY, data.session.id); } catch { /* No private text stored in browser storage. */ }
        requestAnimationFrame(() => resultRef.current?.focus());
      }
      if (data.deleted) {
        setSession(null); setSavedId(null); setConsent(false); setAnswer(''); setRecover(false);
        try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Optional pointer. */ }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Connection lost.'); setRecover(true); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const dailyTurnLimit = testingBudgetCents === undefined ? 20 : Math.floor(testingBudgetCents / 5);
  const testingNotice = `Development testing: practice starts are unlimited. ${dailyTurnLimit === 20 ? 'Twenty' : dailyTurnLimit} attempted turns per UTC day and the shared API budget${testingBudgetCents === undefined ? '' : ` of $${(testingBudgetCents / 100).toFixed(2)}`} still apply.`;
  const scenario = getScenario(session ? session.state.scenarioId : selectedScenario);
  const learning = session && completion(session.state) ? review(session.state) : null;
  const currentChoices = session ? choicesFor(session.state) : [];
  const validAnswer = session?.mode === 'quiz' ? currentChoices.some(choice => choice.id === answer) : !!answer.trim();
  return <div className={styles.layout}>
    {!session && <section className={styles.panel} aria-labelledby="scenario-title">
      <h2 id="scenario-title">Choose a conversation</h2>
      <fieldset className={styles.scenarios} disabled={busy}><legend>Six situations to practise</legend>
        {SCENARIOS.map(item => <label className={styles.scenarioChoice} key={item.id}>
          <input type="radio" name="scenario" value={item.id} checked={selectedScenario === item.id} onChange={() => { setSelectedScenario(item.id); setConsent(false); setAnswer(''); setError(''); }} />
          <span><strong>{item.title}</strong><small>{item.description}</small></span>
        </label>)}
      </fieldset>
    </section>}
    <section className={styles.panel} aria-labelledby="partner-profile">
      <p className="eyebrow">{scenario.title}</p>
      <h2 id="partner-profile">Meet Alex, your fictional partner</h2><p>{PROFILE.description}</p>
      <p>{scenario.situation}</p><p className={styles.help}>{scenario.goal}</p>
      <p className={styles.help}>This is AI-generated practice, not therapy or a prediction about a real relationship. Climate indicators describe this fictional conversation. Alex’s choices are outside your control.</p>
    </section>
    {!session ? <section className={styles.panel} aria-labelledby="start-title">
      <h2 id="start-title">How would you respond?</h2>
      <fieldset className={styles.choices} disabled={busy}><legend>Choose a mode</legend>
        <label className={styles.choice}><input type="radio" name="mode" value="quiz" checked={mode === 'quiz'} onChange={() => setMode('quiz')} />Quiz: select what you would actually do.</label>
        <label className={styles.choice}><input type="radio" name="mode" value="custom" checked={mode === 'custom'} onChange={() => setMode('custom')} />Custom response: write what you would actually say or do.</label>
      </fieldset>
      <p className={styles.help}>Up to five turns, with an earlier finish when there is a resolution, a pause, a boundary or an ending. Your responses and conversation history are sent to OpenAI to generate Alex’s replies and learning feedback. We do not send your account email, journal or check-ins. Avoid names, contact details and other personal information. OpenAI’s API data retention policies still apply.</p>
      <p className={styles.help}>Practices are stored privately in BUS. Access expires after 24 hours; expired content is removed when someone next starts a practice. You can delete your practice here. A content-free usage ledger remains for rate limits. {unlimitedStarts ? testingNotice : `Up to three starts and ${dailyTurnLimit} attempted turns per UTC day, subject to the shared budget.`} Failed attempts also use quota.</p>
      <div className={styles.fields}><label><input type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} />I consent to this AI processing and temporary storage of my practice responses.</label></div>
      <div className={styles.actions}><button disabled={busy || !consent} onClick={() => request({ action: 'start', mode, consent: true, scenario: selectedScenario })}>Start practice</button>
      {savedId && <><button disabled={busy} onClick={() => request({ action: 'load', id: savedId })}>Resume previous practice</button><button disabled={busy} onClick={() => request({ action: 'delete', id: savedId })}>Delete previous practice</button></>}</div>
    </section> : <>
      <section className={styles.panel} aria-labelledby="climate-title">
        <h2 id="climate-title" tabIndex={-1} ref={resultRef}>{learning ? 'Practice complete' : `Turn ${session.state.turns.length + 1} · maximum 5`}</h2>
        <div className={styles.climate}>{climateLabels(session.state.climate).map(({ key, value }) => <label key={key}>{key === 'repair' ? 'Willingness to repair' : key === 'communication' ? 'Communication quality' : key}: {value}/100<meter min={0} max={100} value={value} aria-label={key} /></label>)}</div>
        <p className={styles.help}>These are simulated climate indicators, not a score of your worth. Higher tension means more strain; other higher values mean more connection.</p>
      </section>
      <section className={styles.panel} aria-label="Conversation">
        <ol className={styles.transcript}>
          <li className={`${styles.message} ${styles.partner}`}><strong>Alex</strong><p>{scenario.opening}</p></li>
          {session.state.turns.map((t, i) => <li key={i}><div className={`${styles.message} ${styles.user}`}><strong>You · turn {i + 1}</strong><p>{t.user}</p></div><div className={`${styles.message} ${styles.partner}`}><strong>Alex</strong><p>{t.reply}</p></div></li>)}
        </ol>
        {!learning && <form onSubmit={e => { e.preventDefault(); if (!validAnswer) return; request({ action: 'turn', id: session.id, expected: session.state.turns.length, answer }); }}>
          {session.mode === 'quiz' ? <fieldset className={styles.choices} disabled={busy || recover}><legend>What would you actually do next?</legend>{currentChoices.map(c => <label className={styles.choice} key={c.id}><input type="radio" name="answer" value={c.id} checked={answer === c.id} onChange={() => setAnswer(c.id)} />{c.text}</label>)}</fieldset> : <label className={styles.fields}>What would you actually say or do?<textarea className={styles.textarea} maxLength={1200} required disabled={busy || recover} value={answer} onChange={e => setAnswer(e.target.value)} /><span className={styles.help}>{answer.length}/1,200 characters. Use fictional details.</span></label>}
          <div className={styles.actions}><button disabled={busy || recover || !validAnswer} type="submit">Send response</button></div>
        </form>}
      </section>
      {learning && learning.summary && <section className={styles.panel} aria-labelledby="learning-title">
        <h2 id="learning-title">{learning.outcome}</h2>
        <p>{learning.completion?.description}</p>
        <p className={styles.help}>{session.state.turns.length} {session.state.turns.length === 1 ? 'turn' : 'turns'} · Tension {learning.summary.tensionChange >= 0 ? '+' : ''}{learning.summary.tensionChange} overall · Key moment: turn {learning.summary.turn}</p>
        <p><strong>Your influence:</strong> {learning.summary.user}</p>
        <p><strong>Alex’s contribution:</strong> {learning.summary.partner}</p>
        <p><strong>Outside your control:</strong> {learning.summary.outsideControl}</p>
        <p><strong>Takeaway:</strong> {learning.summary.nextStep}</p>
        <h3 className={styles.review}>Explore the details</h3>
        {learning.turns.map(t => <details className={styles.review} key={t.turn}>
          <summary>Turn {t.turn} · tension {t.tensionChange >= 0 ? '+' : ''}{t.tensionChange}</summary>
          <p><strong>Your influence:</strong> {t.user}</p><p><strong>Alex’s contribution:</strong> {t.partner}</p>
          {t.alternative && <p><strong>Another option:</strong> {t.alternative}</p>}
          <p><strong>Outside your control:</strong> {t.outsideControl}</p>
        </details>)}
        <details className={styles.review}><summary>Other possible outcomes</summary><p>{learning.alternatives}</p></details>
        <p className={styles.help}>Replaying can lead somewhere different. You do not have to earn repair by giving up your boundaries.</p>
      </section>}
      <div className={styles.actions}><button disabled={busy} onClick={() => request({ action: 'load', id: session.id })}>Reload practice</button><button disabled={busy} onClick={() => request({ action: 'delete', id: session.id })}>{learning ? 'Delete and replay' : 'End and delete practice'}</button></div>
    </>}
    {busy && <p role="status">{session ? 'Updating your practice…' : 'Opening your practice…'}</p>}
    {error && <p className={styles.error} role="alert">{error} {recover && session ? 'Use “Reload practice” to confirm the saved turn before sending again.' : ''}</p>}
  </div>;
}
