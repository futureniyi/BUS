import {
  REFLECTION_PROMPTS,
  type ReflectionFieldErrors,
  type ReflectionValidationResult,
  type ValidatedReflectionInput,
} from "@/lib/reflections/contracts";

export function validateReflectionInput(input: unknown): ReflectionValidationResult {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Submit your reflection answers." } };
  }
  const allowed = new Set<string>(REFLECTION_PROMPTS.map(prompt => prompt.name));
  if (Reflect.ownKeys(input).some(key => typeof key !== "string" || !allowed.has(key))) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "The reflection contains unexpected fields." } };
  }
  const values = input as Record<string, unknown>;
  const fieldErrors: ReflectionFieldErrors = {};
  const data: ValidatedReflectionInput = { situation: "", facts: "", assumptions: "", perspective: null, next_step: null };
  for (const prompt of REFLECTION_PROMPTS) {
    const value = values[prompt.name];
    if (prompt.required) {
      if (typeof value !== "string" || !value.trim()) fieldErrors[prompt.name] = "Please answer this prompt before completing your reflection.";
      else data[prompt.name] = value;
    } else {
      if (value !== undefined && value !== null && typeof value !== "string") fieldErrors[prompt.name] = "Enter text or leave this answer blank.";
      else data[prompt.name] = typeof value === "string" && value.trim() ? value : null;
    }
  }
  if (Object.keys(fieldErrors).length) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Check the highlighted answers.", fieldErrors } };
  }
  return { ok: true, data };
}
