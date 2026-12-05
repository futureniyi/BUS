import "server-only";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { validateReflectionInput } from "@/lib/reflections/validation";
import {
  REFLECTION_PAGE_SIZE,
  type ReflectionErrorCode,
  type ReflectionFailure,
  type ReflectionHistory,
  type ReflectionSubmissionResult,
  type ReflectionSummary,
  type SavedReflection,
} from "@/lib/reflections/contracts";

const COLUMNS = "id,user_id,situation,facts,assumptions,perspective,next_step,prompt_version,created_at";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function failure(code: ReflectionErrorCode): ReflectionFailure {
  const messages: Record<ReflectionErrorCode, string> = {
    VALIDATION_ERROR: "Check your reflection answers.",
    AUTH_REQUIRED: "Sign in to save or revisit your reflections.",
    CONFIGURATION_ERROR: "Reflections are not configured. Please try again later.",
    SAVE_FAILED: "We could not confirm your reflection was saved. Check your saved reflections before retrying.",
    LOAD_FAILED: "We could not load your reflections. Please try again.",
  };
  return { ok: false, error: { code, message: messages[code] } };
}
async function authenticate(operation: "SAVE_FAILED" | "LOAD_FAILED") {
  if (!isSupabaseConfigured()) return failure("CONFIGURATION_ERROR");
  try {
    const client = await createClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error) return failure(isAuthSessionMissingError(error) ? "AUTH_REQUIRED" : operation);
    if (!user) return failure("AUTH_REQUIRED");
    return { ok: true as const, client, user };
  } catch { return failure(operation); }
}
export class ReflectionReadError extends Error {
  readonly code: ReflectionErrorCode;
  constructor(error: ReflectionFailure["error"]) {
    super(error.message);
    this.name = "ReflectionReadError";
    this.code = error.code;
  }
}

export async function createReflection(input: unknown): Promise<ReflectionSubmissionResult> {
  const validated = validateReflectionInput(input);
  if (!validated.ok) return validated;
  const auth = await authenticate("SAVE_FAILED");
  if (!auth.ok) return auth;
  try {
    const { data, error } = await auth.client.from("reflections")
      .insert({ user_id: auth.user.id, ...validated.data })
      .select(COLUMNS).single<SavedReflection>();
    if (error || !data || data.user_id !== auth.user.id) return failure("SAVE_FAILED");
    return { ok: true, reflection: data };
  } catch { return failure("SAVE_FAILED"); }
}

export async function getReflections(page = 1): Promise<ReflectionHistory> {
  const offset = (page - 1) * REFLECTION_PAGE_SIZE;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset + REFLECTION_PAGE_SIZE)) {
    throw new ReflectionReadError(failure("LOAD_FAILED").error);
  }
  const auth = await authenticate("LOAD_FAILED");
  if (!auth.ok) throw new ReflectionReadError(auth.error);
  try {
    const { data, error, count } = await auth.client.from("reflections")
      .select("id,situation,created_at", { count: "exact" })
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + REFLECTION_PAGE_SIZE - 1)
      .returns<ReflectionSummary[]>();
    if (error || data === null || count === null) throw new Error("Read failed");
    return { entries: data, page, total: count, pageSize: REFLECTION_PAGE_SIZE };
  } catch { throw new ReflectionReadError(failure("LOAD_FAILED").error); }
}

export async function getReflection(id: string): Promise<SavedReflection | null> {
  const auth = await authenticate("LOAD_FAILED");
  if (!auth.ok) throw new ReflectionReadError(auth.error);
  if (!UUID.test(id)) return null;
  try {
    const { data, error } = await auth.client.from("reflections").select(COLUMNS)
      .eq("id", id).eq("user_id", auth.user.id).maybeSingle<SavedReflection>();
    if (error || (data && data.user_id !== auth.user.id)) throw new Error("Read failed");
    return data;
  } catch { throw new ReflectionReadError(failure("LOAD_FAILED").error); }
}
