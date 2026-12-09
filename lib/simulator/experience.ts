import type { Input } from './input';
import type { Session } from './contracts';
import { completion } from './engine';
import type { Climate } from './contracts';

export function tensionChangeCopy(change: number) {
  if (change < 0) return 'Tension eased. The conversation became calmer.';
  if (change > 0) return 'Tension rose. The conversation became more strained.';
  return 'Tension stayed about the same.';
}

export function climateCopy(key: keyof Climate, value: number) {
  const labels = {
    trust: { title: 'Trust', meaning: 'How much you can count on each other.', levels: ['Trust is low', 'Some trust is there', 'Trust is strong'] },
    communication: { title: 'Understanding each other', meaning: 'How well you both listen and explain your needs.', levels: ['You are talking past each other', 'Some things are getting through', 'You are hearing each other'] },
    tension: { title: 'Tension', meaning: 'How calm or upset things feel between you. Less tension means more calm.', levels: ['The conversation feels calm', 'There is some strain', 'The conversation feels tense'] },
    repair: { title: 'Working things out', meaning: 'How willing you both seem to take a next step.', levels: ['Little effort to work things out', 'Some willingness to try', 'More willingness to try'] },
  };
  const item = labels[key];
  return { title: item.title, meaning: item.meaning, level: item.levels[value < 35 ? 0 : value < 65 ? 1 : 2] };
}

export type PendingTurn = Extract<Input, { action: 'turn' }>;

// A reminder is a delivery check, never an instruction to Alex. Unknown lease
// status fails closed for older servers. The claim RPC remains the final guard.
export function reminderDecision(saved: Session, turn: PendingTurn, pending: unknown, localInFlight: boolean) {
  if (saved.id !== turn.id || saved.state.turns.length < turn.expected) throw Error('Conversation changed');
  if (saved.state.turns.length > turn.expected || completion(saved.state)) return 'received';
  if (localInFlight || pending !== false) return 'waiting';
  return 'retry';
}

export function experienceError(status: number | undefined, detail: unknown, action: Input['action']) {
  // Never display provider/setup/validation details or arbitrary server text.
  const message = typeof detail === 'string' ? detail : '';
  if (status === 401) return 'Please sign in again to continue your conversation.';
  if (status === 404) return 'This conversation is no longer available. You can start a new one.';
  if (status === 429) {
    if (/cooldown|three seconds/i.test(message)) return 'Please give it a few seconds before trying again.';
    if (/three practices/i.test(message)) return 'You’ve reached today’s three conversations. Come back after 00:00 UTC to start another.';
    if (/daily|allowance|quota|attempted turns/i.test(message)) return 'Today’s conversation allowance is used up. You can continue after 00:00 UTC.';
    return 'Replies are temporarily busy. Please try again in a moment.';
  }
  if (action === 'delete') return 'We couldn’t delete this conversation. Please try again.';
  if (action === 'start') return 'We couldn’t open your conversation. Please try again.';
  if (action === 'load') return 'We couldn’t reconnect. Your response is still here. Please try again.';
  return 'Alex’s reply hasn’t arrived. Send a reminder to check for it. Your response is still here.';
}
