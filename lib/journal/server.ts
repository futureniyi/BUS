
import "server-only";

import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { validateJournalInput } from "@/lib/journal/validation";
import type {
  JournalActionResult,
  JournalEntry,
  JournalErrorCode,
  JournalFailure,
  JournalSubmissionResult,
} from "@/lib/journal/contracts";

const JOURNAL_COLUMNS =
  "id,user_id,title,content,created_at,updated_at";

function failure(code: JournalErrorCode): JournalFailure {
  const messages: Record<JournalErrorCode, string> = {
    VALIDATION_ERROR: "Check your journal entry and try again.",
    AUTH_REQUIRED: "Sign in to continue with your journal.",
    CONFIGURATION_ERROR:
      "The journal is not configured. Please try again later.",
    SAVE_FAILED: "We could not save your journal entry. Please try again.",
    LOAD_FAILED: "We could not load your journal entries. Please try again.",
    UPDATE_FAILED: "We could not update your journal entry. Please try again.",
    DELETE_FAILED: "We could not delete your journal entry. Please try again.",
  };

  return {
    ok: false,
    error: { code, message: messages[code] },
  };
}

async function authenticate(
  operation:
    | "SAVE_FAILED"
    | "LOAD_FAILED"
    | "UPDATE_FAILED"
    | "DELETE_FAILED",
) {
  if (!isSupabaseConfigured()) {
    return failure("CONFIGURATION_ERROR");
  }

  try {
    const client = await createClient();
    const {
      data: { user },
      error,
    } = await client.auth.getUser();

    if (error) {
      return failure(
        isAuthSessionMissingError(error) ? "AUTH_REQUIRED" : operation,
      );
    }

    if (!user) {
      return failure("AUTH_REQUIRED");
    }

    return { ok: true as const, client, user };
  } catch {
    return failure(operation);
  }
}

export class JournalReadError extends Error {
  readonly code: JournalErrorCode;

  constructor(error: JournalFailure["error"]) {
    super(error.message);
    this.name = "JournalReadError";
    this.code = error.code;
  }
}

export async function createJournalEntry(
  input: unknown,
): Promise<JournalSubmissionResult> {
  const validated = validateJournalInput(input);

  if (!validated.ok) return validated;

  const auth = await authenticate("SAVE_FAILED");

  if (!auth.ok) return auth;

  try {
    const { data, error } = await auth.client
      .from("journal_entries")
      .insert({
        user_id: auth.user.id,
        ...validated.data,
      })
      .select(JOURNAL_COLUMNS)
      .single<JournalEntry>();

    if (error || !data || data.user_id !== auth.user.id) {
      return failure("SAVE_FAILED");
    }

    return { ok: true, entry: data };
  } catch {
    return failure("SAVE_FAILED");
  }
}

export async function getJournalEntries(): Promise<JournalEntry[]> {
  const auth = await authenticate("LOAD_FAILED");

  if (!auth.ok) {
    throw new JournalReadError(auth.error);
  }

  try {
    const { data, error } = await auth.client
      .from("journal_entries")
      .select(JOURNAL_COLUMNS)
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (
      error ||
      data === null ||
      data.some((entry) => entry.user_id !== auth.user.id)
    ) {
      throw new JournalReadError(failure("LOAD_FAILED").error);
    }

    return data as JournalEntry[];
  } catch {
    throw new JournalReadError(failure("LOAD_FAILED").error);
  }
}

export async function updateJournalEntry(
  entryId: unknown,
  input: unknown,
): Promise<JournalSubmissionResult> {
  if (typeof entryId !== "string" || entryId.trim().length === 0) {
    return failure("VALIDATION_ERROR");
  }

  const validated = validateJournalInput(input);

  if (!validated.ok) return validated;

  const auth = await authenticate("UPDATE_FAILED");

  if (!auth.ok) return auth;

  try {
    const { data, error } = await auth.client
      .from("journal_entries")
      .update(validated.data)
      .eq("id", entryId)
      .eq("user_id", auth.user.id)
      .select(JOURNAL_COLUMNS)
      .maybeSingle<JournalEntry>();

    if (error || !data || data.user_id !== auth.user.id) {
      return failure("UPDATE_FAILED");
    }

    return { ok: true, entry: data };
  } catch {
    return failure("UPDATE_FAILED");
  }
}

export async function deleteJournalEntry(
  entryId: unknown,
): Promise<JournalActionResult> {
  if (typeof entryId !== "string" || entryId.trim().length === 0) {
    return failure("VALIDATION_ERROR");
  }

  const auth = await authenticate("DELETE_FAILED");

  if (!auth.ok) return auth;

  try {
    const { data, error } = await auth.client
      .from("journal_entries")
      .delete()
      .eq("id", entryId)
      .eq("user_id", auth.user.id)
      .select("id")
      .maybeSingle<{ id: string }>();

    if (error || !data) {
      return failure("DELETE_FAILED");
    }

    return { ok: true };
  } catch {
    return failure("DELETE_FAILED");
  }
}
