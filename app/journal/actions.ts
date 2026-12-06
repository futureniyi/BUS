
"use server";

import { revalidatePath } from "next/cache";
import {
  createJournalEntry,
  updateJournalEntry,
  deleteJournalEntry,
} from "@/lib/journal/server";
import type {
  JournalActionResult,
  JournalSubmissionResult,
} from "@/lib/journal/contracts";

function refreshJournal() {
  try {
    revalidatePath("/journal");
  } catch {
    // The mutation is already confirmed. Preserve success so callers do not
    // retry a completed write. The existing Journal UI also calls router.refresh.
  }
}

export async function saveJournalEntry(
  input: unknown,
): Promise<JournalSubmissionResult> {
  const result = await createJournalEntry(input);

  if (result.ok) {
    refreshJournal();
  }

  return result;
}

export async function editJournalEntry(
  entryId: unknown,
  input: unknown,
): Promise<JournalSubmissionResult> {
  const result = await updateJournalEntry(entryId, input);

  if (result.ok) {
    refreshJournal();
  }

  return result;
}

export async function removeJournalEntry(
  entryId: unknown,
): Promise<JournalActionResult> {
  const result = await deleteJournalEntry(entryId);

  if (result.ok) {
    refreshJournal();
  }

  return result;
}
