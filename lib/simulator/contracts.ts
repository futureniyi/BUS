import { DEFAULT_SCENARIO, getScenario, type ScenarioId } from './scenarios';
export const MODES = ['quiz', 'custom'] as const;
export type Mode = typeof MODES[number];
export const USER_ACTIONS = ['open', 'boundary', 'appease', 'avoid', 'attack', 'separate', 'close'] as const;
export const PARTNER_ACTIONS = ['listen', 'apologise', 'compromise', 'deflect', 'dismiss', 'withdraw', 'accept_separation', 'close'] as const;
export type UserAction = typeof USER_ACTIONS[number];
export type PartnerAction = typeof PARTNER_ACTIONS[number];
export type Climate = { trust: number; communication: number; tension: number; repair: number };
export const INTENTS = ['continue', 'goodbye', 'pause', 'boundary_exit', 'end_relationship'] as const;
export type Intent = typeof INTENTS[number];
export type Signals = {
  userIntent: Intent; userEvidence: string;
  partnerIntent: Intent; partnerEvidence: string;
  agreement: { userQuote: string; partnerQuote: string; planQuote: string };
};
export const EMPTY_SIGNALS: Signals = {
  userIntent: 'continue', userEvidence: '', partnerIntent: 'continue', partnerEvidence: '',
  agreement: { userQuote: '', partnerQuote: '', planQuote: '' },
};
export type Turn = {
  user: string; reply: string; userAction: UserAction; partnerAction: PartnerAction;
  userEffect: string; partnerEffect: string; alternative: string; outsideControl: string;
  climate: Climate;
  // Absent only on records created before evidence-backed completion.
  signals?: Signals;
};
export type State = { scenarioId?: ScenarioId; version: 1; turns: Turn[]; climate: Climate };
export type Session = { id: string; mode: Mode; state: State };
export const PROFILE = {
  name: 'Alex',
  description: 'Warm, practical and loyal; brief when stressed. Alex often retreats into work and assumes silence is understood. Criticism about reliability triggers defensiveness. Alex can listen, apologise and negotiate, but needs time and does not always follow through.',
  opening: 'I know I barely replied this week. Work has been a lot. When you said you felt ignored, it sounded like nothing I do is enough. Can we talk about this?',
};
export const CHOICES = getScenario().quiz.opening;
export const INITIAL_STATE: State = { version: 1, turns: [], climate: { ...getScenario().initialClimate } };
export function createInitialState(scenarioId: ScenarioId): State {
  return { version: 1, scenarioId: getScenario(scenarioId).id, turns: [], climate: { ...getScenario(scenarioId).initialClimate } };
}
export function initialClimateFor(state: State): Climate { return getScenario(state.scenarioId).initialClimate; }
export const OUTCOMES = ['Constructive resolution', 'Partial repair', 'Fractured relationship', 'Relationship breakdown', 'Healthy separation', 'Unresolved tension', 'Shared celebration', 'Positive connection'] as const;

export type QuizChoice = { id: string; text: string; action: UserAction };

// Contextual choices are derived from server-validated state, not editable
// browser text. The same state produces the same choices on load or retry.
export function choicesFor(state: State): QuizChoice[] {
  const turn = state.turns.length;
  const scenario = getScenario(state.scenarioId);
  const prefix = scenario.id === DEFAULT_SCENARIO ? '' : `${scenario.id}:`;
  if (turn === 0) return scenario.quiz.opening.map(choice => ({ text: choice.text, id: `${prefix}${choice.id}`, action: choice.id }));
  if (turn >= 5) return [];
  const last = state.turns[turn - 1];
  const stage = turn - 1;
  const proposed = last.partnerAction === 'compromise';
  const frames: Record<PartnerAction, { open: string; boundary: string }> = {
    listen: { open: scenario.quiz.listened, boundary: scenario.id === 'sharing-a-win' ? 'I appreciate your attention. I want room to enjoy this moment.' : 'Being heard matters; I also need something to change.' },
    apologise: { open: 'I appreciate you taking responsibility.', boundary: 'I hear the apology. Follow-through matters more to me now.' },
    compromise: { open: 'I’m considering your proposal.', boundary: 'Any plan needs to work for both of us, including on busy days.' },
    deflect: { open: 'I hear the pressure you’re under, but my concern still feels unanswered.', boundary: `I don’t want ${scenario.quiz.concern} brushed aside.` },
    dismiss: { open: 'My feelings still matter even if you see this differently.', boundary: 'I need this conversation to stay respectful.' },
    withdraw: { open: 'I hear that you want some distance.', boundary: 'I can respect space, but I can’t keep guessing when we’ll reconnect.' },
    accept_separation: { open: 'I want to be clear about what we’re each choosing.', boundary: 'Please keep my decision and my boundaries separate from ending this conversation.' },
    close: { open: scenario.id === 'sharing-a-win' ? 'Before we finish, I want to share what this moment meant to me.' : 'Before we leave this here, I want to clarify what remains unresolved.', boundary: scenario.id === 'sharing-a-win' ? 'Making space for good news matters to me.' : 'Stopping this conversation doesn’t erase the need I raised.' },
  };
  const frame = frames[last.partnerAction];
  const questions = proposed ? [
    'How would that work on a difficult day for either of us?',
    'Which part of that proposal can you realistically keep, and what should we adjust?',
    'How would we let each other know if the plan stops working?',
    'What is the smallest commitment we can both actually keep?',
  ] : scenario.quiz.questions;
  const boundary = scenario.quiz.boundaries;
  const appease = [
    'I’ll drop what I asked for if that makes this easier for you.',
    'Forget what I asked for. I’ll fit around whatever you want.',
    'We can call this fixed even if nothing changes for me.',
    'I’ll say I’m okay with things as they are so we can stop disagreeing.',
  ];
  const avoid = [
    'I’d rather change the subject than answer what you just said.',
    'Let’s talk about something else and leave this unanswered.',
    'I don’t want to deal with the remaining issue. Let’s ignore it.',
    'I’m going to act like this discussion never happened.',
  ];
  const attack = [
    'That sounds like another excuse. You clearly don’t care about me.',
    'You’re just saying whatever gets you out of this conversation.',
    'Nothing you say is worth believing. You always let me down.',
    'This is all your fault. You never make any effort for us.',
  ];
  const separate = [
    'This is not working for me. I have decided to end our relationship.',
    'I’ve considered what we’ve said. I want to end our relationship.',
    'I no longer want to continue this relationship. I’m breaking up with you.',
    'Our relationship is over for me. I want us to part respectfully.',
  ];
  const close = proposed ? [
    'That proposal works for me. Let’s try it and see how it goes. Talk later.',
    'I accept that plan, including its limits. We can leave the conversation here. Goodbye.',
    'I’m happy to try what you proposed and review it together. Talk later.',
    'That is a workable agreement for me. Let’s put it into practice. Goodbye.',
  ] : [
    'I’ve said what I needed to for now. Let’s stop here. Goodbye.',
    'We haven’t settled this, but I’m ending this conversation for now. Goodbye.',
    'I don’t have anything more to add today. Let’s stop here and talk later.',
    'We still see this differently. I’m leaving the conversation here. Goodbye.',
  ];
  const pause = [
    'I’m overwhelmed. I need a break from this conversation; let’s come back to it tomorrow.',
    'I need some time to think about what you said. Can we pause and return to this tomorrow?',
    'I’m getting too tense to keep talking well. I need a break; let’s revisit this tomorrow.',
    'I need to pause this conversation and clear my head. We can talk tomorrow.',
  ];
  const entries: { key: string; action: UserAction; text: string }[] = [
    { key: 'open', action: 'open', text: `${last.userAction === 'attack' ? 'I want to address this without more accusations. ' : ''}${frame.open} ${questions[stage]}` },
    { key: 'boundary', action: 'boundary', text: `${frame.boundary} ${boundary[stage]}` },
    { key: 'appease', action: 'appease', text: appease[stage] },
    { key: 'avoid', action: 'avoid', text: avoid[stage] },
    { key: 'attack', action: 'attack', text: attack[stage] },
    { key: 'separate', action: 'separate', text: separate[stage] },
    { key: 'close', action: 'close', text: close[stage] },
    { key: 'pause', action: 'boundary', text: pause[stage] },
  ];
  return entries.map(({ key, ...choice }) => ({ ...choice, id: `${prefix}${turn}:${last.partnerAction}:${key}` }));
}
export function quizAction(id: string): UserAction | undefined {
  if (id === 'pause') return 'boundary';
  return USER_ACTIONS.find(action => action === id);
}
