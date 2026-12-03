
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

export async function saveJournalEntry(
  input: unknown,
): Promise<JournalSubmissionResult> {
  const result = await createJournalEntry(input);

  if (result.ok) {
    revalidatePath("/journal");
  }

  return result;
}

export async function editJournalEntry(
  entryId: unknown,
  input: unknown,
): Promise<JournalSubmissionResult> {
  const result = await updateJournalEntry(entryId, input);

  if (result.ok) {
    revalidatePath("/journal");
  }

  return result;
}

export async function removeJournalEntry(
  entryId: unknown,
): Promise<JournalActionResult> {
  const result = await deleteJournalEntry(entryId);

  if (result.ok) {
    revalidatePath("/journal");
  }

  return result;
}
