"use server";
import { revalidatePath } from "next/cache";
import { createReflection } from "@/lib/reflections/server";
import type { ReflectionSubmissionResult } from "@/lib/reflections/contracts";

export async function saveReflection(input: unknown): Promise<ReflectionSubmissionResult> {
  // The persistence boundary validates and authenticates every call.
  const result = await createReflection(input);
  if (result.ok) {
    try { revalidatePath("/reflections"); }
    catch {
      // A refresh failure must not report a confirmed write as a failed save.
      return { ...result, refreshRequired: true };
    }
  }
  return result;
}
