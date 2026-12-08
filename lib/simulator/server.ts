import 'server-only';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { getSupabaseConfig } from '@/lib/supabase/config';
import { type Input, answerFor } from './input';
import { advance, completion, validateState } from './engine';
import { generateTurn } from './openai';
import { ProviderFailure } from './provider-error';
import { choicesFor, type Mode, type Session } from './contracts';
import { developmentUnlimitedStarts } from './limits';

export class SimulatorError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function configuration() {
  const budget = Number(process.env.SIMULATOR_DAILY_BUDGET_CENTS ?? '100');
  if (!process.env.OPENAI_API_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY || !Number.isInteger(budget) || budget < 5 || budget > 10000) throw new SimulatorError(503, 'The simulator is not configured yet.');
  return { dailyCalls: Math.floor(budget / 5) };
}
function adminClient() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new SimulatorError(503, 'The simulator is not configured yet.');
  const { url } = getSupabaseConfig();
  return createAdminClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}
function publicSession(row: { id: string; mode: Mode; state: unknown }): Session {
  if (!['quiz', 'custom'].includes(row.mode)) throw Error('Invalid mode');
  return { id: row.id, mode: row.mode, state: validateState(row.state) };
}
export async function execute(userId: string, input: Input) {
  const db = adminClient();
  if (input.action === 'start') {
    configuration();
    // Opportunistic physical cleanup. Expired sessions are already inaccessible.
    const cleanup = await db.from('simulator_sessions').delete().lt('expires_at', new Date().toISOString());
    if (cleanup.error) throw new SimulatorError(503, 'The simulator is temporarily unavailable.');
    if (developmentUnlimitedStarts()) {
      // Local development only. Keep the usage ledger intact; neither existing
      // starts nor paid-turn reservations are deleted or refunded.
      const usage = await db.from('simulator_usage').insert({ user_id: userId, kind: 'start' });
      if (usage.error) throw new SimulatorError(503, 'Could not record this testing practice. Please retry.');
      const created = await db.from('simulator_sessions').insert({ user_id: userId, mode: input.mode })
        .select('id,mode,state').maybeSingle();
      if (created.error || !created.data) throw new SimulatorError(503, 'Could not start this testing practice. Please retry.');
      return { session: publicSession(created.data) };
    }
    const { data, error } = await db.rpc('simulator_start', { p_user: userId, p_mode: input.mode });
    if (error || !data?.[0]) {
      if (error?.message.includes('quota')) throw new SimulatorError(429, 'You can start three practices per UTC day. Try again tomorrow.');
      throw new SimulatorError(503, 'The simulator is temporarily unavailable.');
    }
    return { session: publicSession(data[0]) };
  }
  if (input.action === 'delete') {
    const { error } = await db.from('simulator_sessions').delete().eq('id', input.id).eq('user_id', userId);
    if (error) throw new SimulatorError(503, 'Could not delete this practice. Please retry.');
    return { deleted: true };
  }
  const { data: row, error } = await db.from('simulator_sessions').select('id,mode,state,turn_count').eq('id', input.id).eq('user_id', userId).gt('expires_at', new Date().toISOString()).maybeSingle();
  if (error) throw new SimulatorError(503, 'Could not load this practice.');
  if (!row) throw new SimulatorError(404, 'This practice is unavailable or has expired.');
  const session = publicSession(row);
  if (input.action === 'load') return { session };
  const { dailyCalls } = configuration();
  if (session.state.turns.length !== row.turn_count || row.turn_count !== input.expected || row.turn_count >= 5 || completion(session.state)) throw new SimulatorError(409, 'This practice has changed. Reload it before continuing.');
  let answer: string;
  try { answer = answerFor(session.mode, input.answer, session.state); }
  catch { throw new SimulatorError(400, 'These response options have changed. Reload this practice and choose a current response.'); }
  const { data: claim, error: claimError } = await db.rpc('simulator_claim', { p_user: userId, p_session: input.id, p_expected: input.expected, p_daily_calls: dailyCalls });
  if (claimError || typeof claim !== 'string') {
    if (claimError?.message.includes('quota')) throw new SimulatorError(429, 'Practice limit reached. Wait a few seconds or try again tomorrow.');
    if (claimError?.message.includes('stale')) throw new SimulatorError(409, 'This turn is busy or has changed. Reload before continuing.');
    throw new SimulatorError(503, 'The simulator is temporarily unavailable.');
  }
  let stage: 'generation' | 'transition' | 'save' = 'generation';
  try {
    const fixedAction = session.mode === 'quiz' ? choicesFor(session.state).find(choice => choice.id === input.answer)?.action : undefined;
    const assessment = await generateTurn(session.state, answer, fixedAction);
    stage = 'transition';
    const next = advance(session.state, answer, assessment);
    stage = 'save';
    const { data: saved, error: saveError } = await db.from('simulator_sessions').update({ state: next, turn_count: next.turns.length, claim: null, busy_until: null })
      .eq('id', input.id).eq('user_id', userId).eq('turn_count', input.expected).eq('claim', claim).gt('expires_at', new Date().toISOString()).select('id,mode,state').maybeSingle();
    if (saveError || !saved) throw Error('State not saved');
    return { session: publicSession(saved) };
  } catch (error) {
    // Quota is deliberately not refunded: failed/ambiguous API calls may cost money.
    try {
      await db.from('simulator_sessions').update({ claim: null, busy_until: null }).eq('id', input.id).eq('user_id', userId).eq('claim', claim);
    } catch { /* The lease expires even if cleanup cannot reach the database. */ }
    if (error instanceof ProviderFailure) throw new SimulatorError(error.status, error.message);
    if (stage === 'save') throw new SimulatorError(503, 'The turn could not be confirmed in Supabase. Reload this practice before retrying.');
    if (stage === 'transition') throw new SimulatorError(503, 'The generated turn did not pass the simulator’s state checks. Reload this practice before retrying.');
    throw new SimulatorError(503, 'No new turn could be confirmed. Reload this practice before retrying.');
  }
}
