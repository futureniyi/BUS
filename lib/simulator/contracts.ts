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
export type State = { version: 1; turns: Turn[]; climate: Climate };
export type Session = { id: string; mode: Mode; state: State };
export const PROFILE = {
  name: 'Alex',
  description: 'Warm, practical and loyal; brief when stressed. Alex often retreats into work and assumes silence is understood. Criticism about reliability triggers defensiveness. Alex can listen, apologise and negotiate, but needs time and does not always follow through.',
  opening: 'I know I barely replied this week. Work has been a lot. When you said you felt ignored, it sounded like nothing I do is enough. Can we talk about this?',
};
export const CHOICES = [
  { id: 'open', text: 'I missed hearing from you. What happened this week, and what contact feels realistic for both of us?' },
  { id: 'boundary', text: 'I understand work is busy. I need reliable communication; if you need space, please tell me instead of disappearing.' },
  { id: 'appease', text: 'It’s fine. I’ll stop bringing it up so you don’t have to worry about me.' },
  { id: 'avoid', text: 'I don’t want to talk about this right now. Let’s leave it.' },
  { id: 'attack', text: 'You always have an excuse. If you cared about me, you would make time.' },
  { id: 'separate', text: 'This pattern isn’t working for me. I want to end the relationship respectfully.' },
] as const;
export const INITIAL_STATE: State = { version: 1, turns: [], climate: { trust: 50, communication: 40, tension: 55, repair: 45 } };
export const OUTCOMES = ['Constructive resolution', 'Partial repair', 'Fractured relationship', 'Relationship breakdown', 'Healthy separation', 'Unresolved tension'] as const;

export type QuizChoice = { id: string; text: string; action: UserAction };

// Contextual choices are derived from server-validated state, not editable
// browser text. The same state produces the same choices on load or retry.
export function choicesFor(state: State): QuizChoice[] {
  const turn = state.turns.length;
  if (turn === 0) return CHOICES.map(choice => ({ ...choice, action: quizAction(choice.id)! }));
  if (turn >= 5) return [];
  const last = state.turns[turn - 1];
  const stage = turn - 1;
  const proposed = last.partnerAction === 'compromise';
  const frames: Record<PartnerAction, { open: string; boundary: string }> = {
    listen: { open: 'You’ve heard how the silence affected me.', boundary: 'Being heard matters; I also need something to change.' },
    apologise: { open: 'I appreciate you taking responsibility.', boundary: 'I hear the apology. Follow-through matters more to me now.' },
    compromise: { open: 'I’m considering your proposal.', boundary: 'Any plan needs to work for both of us, including on busy days.' },
    deflect: { open: 'I hear the pressure you’re under, but my concern still feels unanswered.', boundary: 'I don’t want my need for contact brushed aside.' },
    dismiss: { open: 'My feelings still matter even if you see this differently.', boundary: 'I need this conversation to stay respectful.' },
    withdraw: { open: 'I hear that you want some distance.', boundary: 'I can respect space, but I can’t keep guessing when we’ll reconnect.' },
    accept_separation: { open: 'I want to be clear about what we’re each choosing.', boundary: 'Please keep my decision and my boundaries separate from ending this conversation.' },
    close: { open: 'Before we leave this here, I want to clarify what remains unresolved.', boundary: 'Stopping this conversation doesn’t erase the need I raised.' },
  };
  const frame = frames[last.partnerAction];
  const questions = proposed ? [
    'What would that look like on a day when work runs late?',
    'Which part of that proposal can you realistically keep, and what should we adjust?',
    'How would we let each other know if the plan stops working?',
    'What is the smallest commitment we can both actually keep?',
  ] : [
    'What is one realistic way we could stay in contact?',
    'What do you need from me, and what can you offer in return?',
    'Is there a concrete next step we can both agree to?',
    'Is there one workable change here, or are our needs still too different?',
  ];
  const boundary = [
    'I need a clear answer about what you can manage.',
    'I’m willing to be flexible about timing, but not to pretend the silence is fine.',
    'I need us to name what will change, rather than repeat the same reassurance.',
    'If we cannot find a workable change, I need to reconsider what I can accept.',
  ];
  const appease = [
    'I’ll drop what I asked for if that makes this easier for you.',
    'Forget my need for more contact. I’ll fit around whatever you want.',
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
  return entries.map(({ key, ...choice }) => ({ ...choice, id: `${turn}:${last.partnerAction}:${key}` }));
}
export function quizAction(id: string): UserAction | undefined {
  if (id === 'pause') return 'boundary';
  return USER_ACTIONS.find(action => action === id);
}
