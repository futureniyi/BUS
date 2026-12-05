
export type JournalEntry = {
  id: string;
  user_id: string;
  title: string | null;
  content: string;
  created_at: string;
  updated_at: string;
};

export type JournalInput = {
  title: string | null;
  content: string;
};

export type JournalErrorCode =
  | "VALIDATION_ERROR"
  | "AUTH_REQUIRED"
  | "CONFIGURATION_ERROR"
  | "SAVE_FAILED"
  | "LOAD_FAILED"
  | "UPDATE_FAILED"
  | "DELETE_FAILED";

export type JournalFailure = {
  ok: false;
  error: {
    code: JournalErrorCode;
    message: string;
  };
};

export type JournalSubmissionResult =
  | {
      ok: true;
      entry: JournalEntry;
    }
  | JournalFailure;

export type JournalActionResult =
  | {
      ok: true;
    }
  | JournalFailure;

export type JournalValidationResult =
  | {
      ok: true;
      data: JournalInput;
    }
  | JournalFailure;
