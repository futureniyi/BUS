import { createClient } from '@/lib/supabase/server';
import { parseInput } from '@/lib/simulator/input';
import { execute, SimulatorError } from '@/lib/simulator/server';

export const runtime = 'nodejs';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
export async function POST(request: Request) {
  const respond = (body: unknown, status = 200) => Response.json(body, { status, headers });
  // Cookie-authenticated mutations are same-origin only. No permissive CORS.
  if (request.headers.get('origin') !== new URL(request.url).origin) return respond({ error: 'Request origin rejected.' }, 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return respond({ error: 'JSON required.' }, 415);
  try {
    const db = await createClient();
    const { data: { user }, error } = await db.auth.getUser();
    if (error || !user) return respond({ error: 'Please sign in again.' }, 401);
    // Read a bounded stream: Content-Length is not trusted.
    const reader = request.body?.getReader();
    if (!reader) return respond({ error: 'Request required.' }, 400);
    const chunks: Uint8Array[] = []; let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 8192) { await reader.cancel(); return respond({ error: 'Request too large.' }, 413); }
      chunks.push(value);
    }
    let input;
    try { input = parseInput(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
    catch { return respond({ error: 'Invalid request. Consent is required and responses must be 1–1,200 characters.' }, 400); }
    return respond(await execute(user.id, input));
  } catch (error) {
    if (error instanceof SimulatorError) return respond({ error: error.message }, error.status);
    return respond({ error: 'The simulator is temporarily unavailable.' }, 503);
  }
}
