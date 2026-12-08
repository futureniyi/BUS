import { isScenarioId, type ScenarioId } from './scenarios';
import { choicesFor, INITIAL_STATE, MODES, type Mode, type State } from './contracts';
export type Input = { action: 'start'; mode: Mode; consent: true; scenario?: ScenarioId } | { action: 'turn'; id: string; expected: number; answer: string } | { action: 'load'; id: string } | { action: 'delete'; id: string };
export function parseInput(raw: unknown): Input {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid request');
  const v = raw as Record<string, unknown>;
  const fields = v.action === 'start' ? ['action', 'mode', 'consent', ...(Object.hasOwn(v, 'scenario') ? ['scenario'] : [])] : v.action === 'turn' ? ['action','id','expected','answer'] : ['action','id'];
  if (Object.keys(v).length !== fields.length || fields.some(k => !Object.hasOwn(v,k))) throw Error('Invalid request');
  if (v.action === 'start') {
    if (Object.hasOwn(v, 'scenario') && !isScenarioId(v.scenario)) throw Error('Unknown scenario');
    if (!MODES.includes(v.mode as never) || v.consent !== true) throw Error('Consent and mode required');
  } else {
    if (!['turn','load','delete'].includes(v.action as string) || typeof v.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v.id)) throw Error('Invalid session');
    if (v.action === 'turn' && (!Number.isInteger(v.expected) || Number(v.expected) < 0 || Number(v.expected) > 4 || typeof v.answer !== 'string' || !v.answer.trim() || v.answer.length > 1200)) throw Error('Enter a response of 1–1,200 characters');
  }
  return v as Input;
}
export function answerFor(mode: Mode, answer: string, state: State = INITIAL_STATE) {
  if (mode === 'custom') return answer.trim();
  const choice = choicesFor(state).find(c => c.id === answer);
  if (!choice) throw Error('Select an available response');
  return choice.text;
}
