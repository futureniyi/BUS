// Client-safe shared contract. No user identity or generated fields are inputs.
export const REFLECTION_PROMPT_VERSION = "facts-assumptions-v1";
export const REFLECTION_PAGE_SIZE = 20;

export const REFLECTION_PROMPTS = [
  {
    name: "situation",
    label: "What happened?",
    help: "Describe the situation you want to reflect on.",
    required: true,
  },
  {
    name: "facts",
    label: "What did you observe?",
    help: "Facts are what you directly saw, heard, or can verify. For example: ‘They have not replied since yesterday.’",
    required: true,
  },
  {
    name: "assumptions",
    label: "What are you assuming?",
    help: "Separate interpretations from observations. ‘They are upset with me’ is an assumption unless you have evidence. If you have no assumptions, say so.",
    required: true,
  },
  {
    name: "perspective",
    label: "What else might explain this?",
    help: "Consider another possibility without needing to decide which explanation is true.",
    required: false,
  },
  {
    name: "next_step",
    label: "What would you like to do next?",
    help: "Choose a small, thoughtful step, or give yourself time before responding.",
    required: false,
  },
] as const;

export type ReflectionField = (typeof REFLECTION_PROMPTS)[number]["name"];
export type ReflectionInput = {
  situation: string;
  facts: string;
  assumptions: string;
  perspective?: string | null;
  next_step?: string | null;
};
export type ValidatedReflectionInput = {
  situation: string;
  facts: string;
  assumptions: string;
  perspective: string | null;
  next_step: string | null;
};
export type SavedReflection = ValidatedReflectionInput & {
  id: string;
  user_id: string;
  prompt_version: string;
  created_at: string;
};
export type ReflectionSummary = Pick<SavedReflection, "id" | "situation" | "created_at">;
export type ReflectionFieldErrors = Partial<Record<ReflectionField, string>>;
export type ReflectionErrorCode =
  | "VALIDATION_ERROR" | "AUTH_REQUIRED" | "CONFIGURATION_ERROR"
  | "SAVE_FAILED" | "LOAD_FAILED";
export type ReflectionFailure = {
  ok: false;
  error: { code: ReflectionErrorCode; message: string; fieldErrors?: ReflectionFieldErrors };
};
export type ReflectionSubmissionResult =
  | { ok: true; reflection: SavedReflection; refreshRequired?: true }
  | ReflectionFailure;
export type ReflectionValidationResult =
  | { ok: true; data: ValidatedReflectionInput }
  | ReflectionFailure;
export type ReflectionHistory = {
  entries: ReflectionSummary[];
  page: number;
  total: number;
  pageSize: number;
};
