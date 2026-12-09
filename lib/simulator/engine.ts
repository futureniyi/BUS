import { INITIAL_STATE, createInitialState, initialClimateFor, INTENTS, PARTNER_ACTIONS, USER_ACTIONS, type Climate, type Intent, type Signals, type State, type Turn } from './contracts';
import { ValidationFailure } from './validation-error';
export type Assessment = Omit<Turn, 'user' | 'climate' | 'signals'> & { signals: Signals };
type LegacyAssessment = Omit<Assessment, 'signals'> & { signals?: Signals };
const keys = ['trust', 'communication', 'tension', 'repair'] as const;
const userEffects = {
  open: [5, 9, -6, 6], boundary: [3, 8, -2, 4], appease: [-2, -6, -1, -4],
  avoid: [-3, -6, 3, -5], attack: [-10, -9, 12, -8], separate: [0, 3, 0, 0], close: [0, 0, 0, 0],
};
const partnerEffects = {
  listen: [5, 7, -6, 5], apologise: [7, 5, -8, 8], compromise: [6, 8, -7, 9],
  deflect: [-4, -6, 6, -5], dismiss: [-9, -8, 11, -9], withdraw: [-5, -7, 5, -7],
  accept_separation: [2, 5, -8, 2], close: [0, 0, 0, 0],
};
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function exactFields(value: Record<string, unknown>, fields: string[]) {
  if (Object.keys(value).length !== fields.length || fields.some(k => !Object.hasOwn(value, k))) throw new ValidationFailure('Invalid model output');
}
export function validateAssessment(value: unknown, legacy = false): Assessment {
  if (!object(value)) throw new ValidationFailure('Invalid model output');
  const fields = ['reply', 'userAction', 'partnerAction', 'userEffect', 'partnerEffect', 'alternative', 'outsideControl'];
  if (!legacy || Object.hasOwn(value, 'signals')) fields.push('signals');
  exactFields(value, fields);
  if (!USER_ACTIONS.includes(value.userAction as never) || !PARTNER_ACTIONS.includes(value.partnerAction as never)) throw new ValidationFailure('Invalid action');
  for (const k of ['reply', 'userEffect', 'partnerEffect', 'alternative', 'outsideControl']) {
    if (typeof value[k] !== 'string' || !value[k].trim() || value[k].length > (k === 'reply' ? 900 : 500)) throw new ValidationFailure('Invalid text');
  }
  if (value.signals !== undefined) {
    const signals = value.signals;
    if (!object(signals)) throw new ValidationFailure('Invalid signals');
    exactFields(signals, ['userIntent', 'userEvidence', 'partnerIntent', 'partnerEvidence', 'agreement']);
    if (!INTENTS.includes(signals.userIntent as never) || !INTENTS.includes(signals.partnerIntent as never)) throw new ValidationFailure('Invalid intent');
    for (const k of ['userEvidence', 'partnerEvidence']) if (typeof signals[k] !== 'string' || signals[k].length > 300) throw new ValidationFailure('Invalid evidence');
    if (!object(signals.agreement)) throw new ValidationFailure('Invalid agreement');
    exactFields(signals.agreement, ['userQuote', 'partnerQuote', 'planQuote']);
    for (const v of Object.values(signals.agreement)) if (typeof v !== 'string' || v.length > 300) throw new ValidationFailure('Invalid agreement evidence');
  }
  return value as Assessment;
}

// An intentionally conservative independent gate for this English scenario.
// The model's intent label AND an actual, direct relationship-ending statement
// are required. "Goodbye", "end this conversation", wishes and hypothetical or
// negated breakups never establish relationship termination on their own.
export function explicitTermination(text: string) {
  const normalized = text.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, '').replace(/(?:^|\s)'[^']+'(?=\s|[.,!?]|$)/g, '').toLowerCase().replace(/[’‘]/g, "'");
  const sentences = normalized.split(/[.!?;\n]+/).map(s => s.trim());
  return sentences.some(sentence => {
    if (/\b(?:end|ending)\s+(?:our|this|the|my|your)\s+relationship\s+with\s+(?:my|your|an|the)\s+(?:ex|family|parents)\b/.test(sentence)) return false;
    if (/\b(if|unless|might|maybe|perhaps|would|could|whether|wonder|worried|afraid|fear)\b/.test(sentence)) return false;
    if (/\bi\s+(?:don't|do not|no longer)\s+want\s+to\s+(?:be\s+(?:in\s+(?:this|our|the)\s+relationship|together|your partner)|continue\s+(?:this|our|the)\s+relationship)\b/.test(sentence)) return true;
    if (/\b(not|never|don't|doesn't|didn't|won't|can't|cannot)\b/.test(sentence)) return false;
    if (/\b(talk|talking|discuss|discussing|imagine|imagining|pretend|pretending|said|saying|says|told|wrote|quoted|quote|example|sentence|phrase)\b/.test(sentence)) return false;
    return /\b(?:i|we)\s+(?:(?:have|has)\s+)?(?:decided\s+to\s+|want\s+to\s+|need\s+to\s+|am\s+|are\s+|will\s+)?(?:end|ending)\s+(?:our|this|the)\s+(?:romantic\s+)?relationship\b/.test(sentence)
      || /\b(?:i(?:'m| am)|we(?:'re| are))\s+breaking\s+up\b/.test(sentence)
      || /\blet'?s\s+(?:break\s+up|end\s+(?:our|this|the)\s+relationship)\b/.test(sentence)
      || /\b(?:i|we)\s+(?:have\s+)?decided\s+to\s+break\s+up\b/.test(sentence)
      || /\b(?:our|this)\s+relationship\s+is\s+over\b/.test(sentence)
      || /\b(?:i|we)\s+(?:am|are)\s+(?:no longer|done)\s+(?:being\s+)?(?:your\s+partner|a\s+couple|in\s+(?:this|our)\s+relationship)\b/.test(sentence);
  });
}
function comparable(text: string) {
  return text.normalize('NFKC').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}
function excerpt(text: string) {
  const value = comparable(text);
  // Models sometimes include presentation quotation marks inside the JSON
  // string. Removing a matching outer pair preserves the actual quoted words.
  return value.length >= 2 && (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")) ? value.slice(1, -1).trim() : value;
}
function quoteMatches(quote: string, source: string) {
  const value = excerpt(quote).replace(/[.!?]+$/, ''), actual = comparable(source).replace(/[.!?]+$/, '');
  if (!value) return false;
  if (actual === value) return true;
  // Verbatim excerpts may be short ("Yes", "8pm"). Require complete tokens
  // at both ends, rather than an arbitrary minimum length or a partial word.
  const word = /[\p{L}\p{N}_'\-]/u;
  let start = actual.indexOf(value);
  while (start !== -1) {
    const before = Array.from(actual.slice(0, start)).at(-1) ?? '';
    const after = Array.from(actual.slice(start + value.length))[0] ?? '';
    if ((!word.test(value[0]) || !word.test(before)) && (!word.test(value.at(-1)!) || !word.test(after))) return true;
    start = actual.indexOf(value, start + 1);
  }
  return false;
}
function closingIntent(value: Intent, evidence: string): Intent {
  if (/\b(if|might|would|could|imagine|pretend|quoted)\b/i.test(evidence)) return 'continue';
  if (value === 'goodbye') return /\b(bye|goodbye|talk (?:later|soon)|see you (?:later|soon|tomorrow)|good ?night|that['’]s all|that is all|end (?:this|the|our) (?:conversation|chat)|stop (?:here|for now))\b/i.test(evidence) ? value : 'continue';
  if (value === 'pause') return !/\b(?:don't|do not|never) (?:need|want|take)\b/i.test(evidence) && /\b(pause|take a break|need (?:a break|some space|time)|come back|talk tomorrow|revisit|continue (?:later|tomorrow))\b/i.test(evidence) ? value : 'continue';
  if (value === 'boundary_exit') return /\b(stop|end|ending|leave|leaving|step away|disengage|won't continue|will not continue|won't stay|will not stay|can't continue|cannot continue|not continuing)\b/i.test(evidence) ? value : 'continue';
  return value;
}
function intent(value: Intent, evidence: string, source: string): Intent {
  if (value === 'continue') return value;
  if (!quoteMatches(evidence, source)) throw new ValidationFailure('Ungrounded intent');
  if (value === 'end_relationship' && (!explicitTermination(evidence) || !explicitTermination(source))) {
    if (/\b(break from (?:this|the) conversation|pause (?:this|the) conversation|take a break|talk tomorrow)\b/i.test(source)) return closingIntent('pause', evidence);
    return closingIntent('goodbye', evidence);
  }
  return closingIntent(value, evidence);
}
function groundedSignals(state: State, user: string, a: Assessment): Signals {
  const s = structuredClone(a.signals);
  s.userEvidence = excerpt(s.userEvidence);
  s.partnerEvidence = excerpt(s.partnerEvidence);
  for (const key of ['userQuote', 'partnerQuote', 'planQuote'] as const) s.agreement[key] = excerpt(s.agreement[key]);
  s.userIntent = intent(s.userIntent, s.userEvidence, user);
  s.partnerIntent = intent(s.partnerIntent, s.partnerEvidence, a.reply);
  if (s.userIntent === 'continue') s.userEvidence = '';
  if (s.partnerIntent === 'continue') s.partnerEvidence = '';
  const agreement = s.agreement;
  const supplied = Object.values(agreement).filter(Boolean).length;
  if (supplied !== 0) {
    if (supplied !== 3) throw new ValidationFailure('Incomplete agreement');
    if (/\b(?:that|this|it) (?:doesn't|does not|won't|will not) work\b|\bi (?:don't|do not|cannot|can't|won't|will not) (?:agree|accept|commit)\b/i.test(agreement.userQuote + ' ' + agreement.partnerQuote)) throw new ValidationFailure('Contradicted agreement');
    const users = [...state.turns.map(t => t.user), user];
    const replies = [...state.turns.map(t => t.reply), a.reply];
    if (!users.some(source => quoteMatches(agreement.userQuote, source)) || !replies.some(source => quoteMatches(agreement.partnerQuote, source))) throw new ValidationFailure('Ungrounded agreement');
    if (!quoteMatches(agreement.userQuote, user) && !quoteMatches(agreement.partnerQuote, a.reply)) throw new ValidationFailure('Stale agreement');
    if (!quoteMatches(agreement.planQuote, agreement.userQuote) && !quoteMatches(agreement.planQuote, agreement.partnerQuote)) throw new ValidationFailure('Ungrounded plan');
  }
  return s;
}
function termination(turn: Turn) {
  if (turn.signals) return turn.signals.userIntent === 'end_relationship' || turn.signals.partnerIntent === 'end_relationship';
  // Legacy action labels are insufficient evidence too. Preserve stored climate
  // but never retroactively infer a breakup from its old "separate" enum alone.
  return turn.userAction === 'separate' && explicitTermination(turn.user)
    || turn.partnerAction === 'accept_separation' && explicitTermination(turn.reply);
}
function supportive(turn: Turn) {
  return ['open', 'boundary', 'close'].includes(turn.userAction)
    && ['listen', 'apologise', 'compromise', 'close'].includes(turn.partnerAction);
}
function resolved(state: State) {
  const t = state.turns.at(-1), c = state.climate;
  return !!t && supportive(t) && !!t.signals?.agreement.planQuote
    && c.trust >= 55 && c.communication >= 55 && c.repair >= 55 && c.tension <= 45;
}
export function completion(state: State): { reason: 'resolution' | 'relationship_ended' | 'boundary' | 'pause' | 'goodbye' | 'turn_limit'; description: string } | null {
  if (!state.turns.length) return null;
  if (state.turns.some(termination)) return { reason: 'relationship_ended', description: 'A relationship ending was explicitly stated. Calm indicators can reflect respectful closure; they do not override that decision.' };
  const last = state.turns.at(-1)!;
  const intents = last.signals ? [last.signals.userIntent, last.signals.partnerIntent] : [];
  if (intents.includes('boundary_exit')) return { reason: 'boundary', description: 'The conversation stopped to respect a boundary. Disengaging from this exchange does not mean ending the relationship.' };
  if (intents.includes('pause')) return { reason: 'pause', description: 'The conversation is paused, not the relationship. The underlying issue may still need a later conversation.' };
  if (resolved(state)) return { reason: 'resolution', description: 'You both agreed on a concrete next step. The conversation can finish without repeating that agreement.' };
  if (intents.includes('goodbye')) return { reason: 'goodbye', description: 'The conversation ended. An ordinary goodbye is not a relationship ending.' };
  if (state.turns.length >= 5) return { reason: 'turn_limit', description: 'The five-turn limit was reached. No further resolution is assumed.' };
  return null;
}
function applyTurn(state: State, user: string, raw: unknown, replay = false): State {
  if (state.version !== 1 || state.turns.length >= 5 || !replay && completion(state)) throw new ValidationFailure('Conversation complete');
  const a: LegacyAssessment = validateAssessment(raw, replay);
  if (a.signals) {
    a.signals = groundedSignals(state, user, a as Assessment);
    const currentEnding = a.signals.userIntent === 'end_relationship' || a.signals.partnerIntent === 'end_relationship';
    const priorEnding = state.turns.some(termination);
    // Prevent an erroneous action label from turning "talk later" into a breakup
    // or from applying breakup scoring without a verified relationship decision.
    if (a.userAction === 'separate' && a.signals.userIntent !== 'end_relationship') a.userAction = 'close';
    if (a.partnerAction === 'accept_separation' && !currentEnding && !priorEnding) a.partnerAction = 'close';
    if (a.signals.userIntent === 'end_relationship') a.userAction = 'separate';
    if (a.signals.userIntent === 'goodbye' && a.userAction === 'open') a.userAction = 'close';
  }
  const climate = { ...state.climate };
  keys.forEach((key, i) => { climate[key] = Math.max(0, Math.min(100, climate[key] + userEffects[a.userAction][i] + partnerEffects[a.partnerAction][i])); });
  return { version: 1, ...(state.scenarioId !== undefined ? { scenarioId: state.scenarioId } : {}), climate, turns: [...state.turns, { ...a, user, climate }] };
}
export function advance(state: State, user: string, raw: unknown): State {
  return applyTurn(state, user, raw);
}
export function outcome(state: State) {
  const end = completion(state);
  if (!end) return null;
  const c = state.climate, last = state.turns.at(-1)!;
  if (end.reason === 'relationship_ended') {
    if (last.partnerAction === 'accept_separation' && c.tension <= 60 && c.communication >= 40) return 'Healthy separation';
    return 'Relationship breakdown';
  }
  if (end.reason === 'resolution') return state.scenarioId === 'sharing-a-win' ? 'Shared celebration' : 'Constructive resolution';
  const baseline = initialClimateFor(state);
  const progress = c.trust > baseline.trust || c.communication > baseline.communication || c.repair > baseline.repair;
  if (progress && c.trust >= 45 && c.communication >= 40 && c.repair >= 45 && c.tension < 60) return state.scenarioId === 'sharing-a-win' ? 'Positive connection' : 'Partial repair';
  if (c.trust < 30 || c.tension >= 80) return 'Fractured relationship';
  return 'Unresolved tension';
}
export function validateState(raw: unknown): State {
  if (!object(raw)) throw new ValidationFailure('Invalid state');
  const s = raw as unknown as State;
  if (s.version !== 1 || !Array.isArray(s.turns) || s.turns.length > 5) throw new ValidationFailure('Invalid state');
  let rebuilt: State = s.scenarioId === undefined ? structuredClone(INITIAL_STATE) : createInitialState(s.scenarioId);
  for (const turn of s.turns) {
    if (!turn || typeof turn.user !== 'string' || !turn.user.trim() || turn.user.length > 1200) throw new ValidationFailure('Invalid turn');
    if (rebuilt.turns.at(-1)?.signals && completion(rebuilt)) throw new ValidationFailure('Turn after completion');
    const { user, climate, ...assessment } = turn;
    rebuilt = applyTurn(rebuilt, user, assessment, true);
    if (keys.some(k => climate?.[k] !== rebuilt.climate[k])) throw new ValidationFailure('Invalid climate');
  }
  if (keys.some(k => s.climate?.[k] !== rebuilt.climate[k])) throw new ValidationFailure('Invalid climate');
  return rebuilt;
}
function distinct(texts: string[]) {
  const result: string[] = [];
  for (const text of texts) {
    const tokens = new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    if (!result.some(previous => {
      const negated = (value: string) => /\b(not|never|don't|avoid|stop|without)\b/i.test(value);
      if (negated(previous) !== negated(text)) return false;
      if ((previous.match(/\d+/g) ?? []).join(',') !== (text.match(/\d+/g) ?? []).join(',')) return false;
      const other = new Set(previous.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
      const overlap = [...tokens].filter(token => other.has(token)).length;
      return overlap / Math.max(1, Math.min(tokens.size, other.size)) >= 0.8;
    })) result.push(text);
  }
  return result;
}
export function review(state: State) {
  const last = state.turns.at(-1), end = completion(state);
  const impact = (turn: Turn, i: number) => keys.reduce((total, key) => total + Math.abs(turn.climate[key] - (i ? state.turns[i - 1].climate[key] : initialClimateFor(state)[key])), 0);
  const turningPoint = state.turns.reduce((best, turn, i) => impact(turn, i) > impact(state.turns[best], best) ? i : best, 0);
  const significant = state.turns[turningPoint];
  const alternatives = distinct(state.turns.map(t => t.alternative));
  return {
    outcome: outcome(state), completion: end,
    summary: last ? { turn: turningPoint + 1, user: significant.userEffect, partner: significant.partnerEffect, outsideControl: last.outsideControl, nextStep: alternatives.at(-1) ?? '', tensionChange: state.climate.tension - initialClimateFor(state).tension } : null,
    turns: state.turns.map((t, i) => ({ turn: i + 1, user: t.userEffect, partner: t.partnerEffect, alternative: alternatives.includes(t.alternative) && state.turns.findIndex(turn => turn.alternative === t.alternative) === i ? t.alternative : null, outsideControl: t.outsideControl,
      tensionChange: t.climate.tension - (i ? state.turns[i - 1].climate.tension : initialClimateFor(state).tension) })),
    alternatives: end?.reason === 'relationship_ended'
      ? 'A different earlier conversation might have supported repair, but neither person owes continued contact. A respectful ending can coexist with trust. You cannot guarantee another person will want to continue.'
      : state.scenarioId === 'sharing-a-win'
        ? 'A distraction-free moment or an agreed celebration can strengthen connection. Different reactions need not mean lack of care; repeated dismissal can leave someone feeling unsupported. You cannot guarantee another person’s reaction.'
      : 'Mutual commitments can support constructive resolution; repeated dismissal can leave the relationship fractured or tension unresolved. Respectful separation requires an actual decision to end the relationship. A different reply cannot guarantee Alex will change.',
  };
}
export function climateLabels(c: Climate) { return keys.map(key => ({ key, value: c[key] })); }
