
import type {
  JournalInput,
  JournalValidationResult,
} from "@/lib/journal/contracts";

const MAX_TITLE_LENGTH = 120;
const MAX_CONTENT_LENGTH = 10000;

export function validateJournalInput(input: unknown): JournalValidationResult {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please enter a valid journal entry.",
      },
    };
  }

  const value = input as Record<string, unknown>;

  if (
    typeof value.content !== "string" ||
    value.content.trim().length === 0
  ) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Your journal entry cannot be empty.",
      },
    };
  }

  if (value.content.length > MAX_CONTENT_LENGTH) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Your entry must be 10,000 characters or fewer.",
      },
    };
  }

  if (
    value.title !== undefined &&
    value.title !== null &&
    typeof value.title !== "string"
  ) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please enter a valid title.",
      },
    };
  }

  const title =
    typeof value.title === "string" ? value.title.trim() : "";

  if (title.length > MAX_TITLE_LENGTH) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Your title must be 120 characters or fewer.",
      },
    };
  }

  const data: JournalInput = {
    title: title.length > 0 ? title : null,
    content: value.content.trim(),
  };

  return { ok: true, data };
}
