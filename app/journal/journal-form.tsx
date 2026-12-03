
"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  editJournalEntry,
  removeJournalEntry,
  saveJournalEntry,
} from "@/app/journal/actions";
import type { JournalEntry } from "@/lib/journal/contracts";

type JournalFormProps = {
  initialEntries: JournalEntry[];
  loadError: string | null;
};

export function JournalForm({
  initialEntries,
  loadError,
}: JournalFormProps) {
  const router = useRouter();

  const [entries, setEntries] = useState(initialEntries);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  function resetForm() {
    setTitle("");
    setContent("");
    setEditingId(null);
    setSuccessMessage("");
    setErrorMessage("");
  }

  function handleEdit(entry: JournalEntry) {
    setTitle(entry.title ?? "");
    setContent(entry.content);
    setEditingId(entry.id);
    setDeletingId(null);
    setSuccessMessage("");
    setErrorMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSaving || isDeleting) return;

    setSuccessMessage("");
    setErrorMessage("");

    if (!content.trim()) {
      setErrorMessage("Your journal entry cannot be empty.");
      return;
    }

    if (title.length > 120) {
      setErrorMessage("Your title must be 120 characters or fewer.");
      return;
    }

    if (content.length > 10000) {
      setErrorMessage("Your entry must be 10,000 characters or fewer.");
      return;
    }

    setIsSaving(true);

    try {
      const input = {
        title: title.trim() || null,
        content: content.trim(),
      };

      const result = editingId
        ? await editJournalEntry(editingId, input)
        : await saveJournalEntry(input);

      if (!result.ok) {
        setErrorMessage(
          result.error.code === "AUTH_REQUIRED"
            ? "Your session may have ended. Please sign in again."
            : result.error.message,
        );
        return;
      }

      const savedEntry = result.entry;

      setEntries((currentEntries) => {
        const updatedEntries = editingId
          ? currentEntries.map((entry) =>
              entry.id === savedEntry.id ? savedEntry : entry,
            )
          : [savedEntry, ...currentEntries];

        return updatedEntries.sort(
          (a, b) =>
            Date.parse(b.created_at) - Date.parse(a.created_at),
        );
      });

      resetForm();
      setSuccessMessage(
        editingId
          ? "Your journal entry has been updated."
          : "Your journal entry has been saved.",
      );

      router.refresh();
    } catch {
      setErrorMessage(
        "We could not save your entry. Your writing has been kept here. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(entryId: string) {
    if (isDeleting || isSaving) return;

    setIsDeleting(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const result = await removeJournalEntry(entryId);

      if (!result.ok) {
        setErrorMessage(
          result.error.code === "AUTH_REQUIRED"
            ? "Your session may have ended. Please sign in again."
            : result.error.message,
        );
        return;
      }

      setEntries((currentEntries) =>
        currentEntries.filter((entry) => entry.id !== entryId),
      );

      if (editingId === entryId) {
        resetForm();
      }

      setDeletingId(null);
      setSuccessMessage("Your journal entry has been deleted.");
      router.refresh();
    } catch {
      setErrorMessage(
        "We could not delete this entry. Please try again.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  function formatDate(value: string) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Date unavailable";
    }

    return new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
    }).format(date);
  }

  return (
    <div className="journal-layout">
      <section
        className="check-in-form-panel journal-form-panel"
        aria-labelledby="journal-form-title"
      >
        <p className="eyebrow">A practice in reflection</p>

        <h2 id="journal-form-title">
          {editingId ? "Edit your entry" : "What's on your mind?"}
        </h2>

        <form
          className="check-in-form"
          noValidate
          onSubmit={handleSubmit}
        >
          <label className="check-in-note-label" htmlFor="journal-title">
            Title <span className="check-in-optional">(optional)</span>
          </label>

          <input
            className="journal-title-input"
            disabled={isSaving || isDeleting}
            id="journal-title"
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Give your entry a title"
            type="text"
            value={title}
          />

          <label
            className="check-in-note-label"
            htmlFor="journal-content"
          >
            Your thoughts
          </label>

          <textarea
            className="check-in-note journal-content-input"
            disabled={isSaving || isDeleting}
            id="journal-content"
            maxLength={10000}
            onChange={(event) => setContent(event.target.value)}
            placeholder="Take your time. Write whatever is on your mind..."
            rows={9}
            value={content}
          />

          <p className="check-in-field-help">
            Your entries are private and saved to your account.
          </p>

          <p className="journal-character-count">
            {content.length.toLocaleString()} / 10,000 characters
          </p>

          {errorMessage && (
            <div
              className="check-in-feedback check-in-feedback-error"
              role="alert"
            >
              <p>{errorMessage}</p>
              <span>Your writing has been kept in the form.</span>
              {errorMessage.includes("session") && (
                <Link className="text-link" href="/login?next=%2Fjournal">
                  Go to sign in
                </Link>
              )}
            </div>
          )}

          {successMessage && (
            <p
              className="check-in-feedback"
              role="status"
              aria-live="polite"
            >
              {successMessage}
            </p>
          )}

          <div className="journal-form-actions">
            <button
              className="button button-primary check-in-submit"
              disabled={isSaving || isDeleting}
              type="submit"
            >
              {isSaving
                ? "Saving..."
                : editingId
                  ? "Update entry"
                  : "Save entry"}
            </button>

            {editingId && (
              <button
                className="button button-outline"
                disabled={isSaving || isDeleting}
                onClick={resetForm}
                type="button"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      <section
        className="journal-entries"
        aria-labelledby="journal-entries-title"
      >
        <div className="journal-entries-heading">
          <div>
            <p className="eyebrow">Your writing</p>
            <h2 id="journal-entries-title">Journal entries</h2>
          </div>
          <span className="journal-entry-count">
            {entries.length} {entries.length === 1 ? "entry" : "entries"}
          </span>
        </div>

        {loadError ? (
          <div className="journal-empty-state" role="alert">
            <p>{loadError}</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="journal-empty-state">
            <h3>Your journal starts here.</h3>
            <p>
              Whenever you&apos;re ready, put your thoughts into words.
              Your saved entries will appear here.
            </p>
          </div>
        ) : (
          <div className="journal-entry-list">
            {entries.map((entry) => (
              <article className="journal-entry-card" key={entry.id}>
                <div className="journal-entry-meta">
                  <span>{formatDate(entry.created_at)}</span>
                </div>

                <h3>{entry.title || "Untitled entry"}</h3>

                <p className="journal-entry-content">
                  {entry.content}
                </p>

                {deletingId === entry.id ? (
                  <div className="journal-delete-confirmation">
                    <p>Delete this entry? This cannot be undone.</p>
                    <button
                      className="journal-delete-button"
                      disabled={isDeleting}
                      onClick={() => handleDelete(entry.id)}
                      type="button"
                    >
                      {isDeleting ? "Deleting..." : "Yes, delete"}
                    </button>
                    <button
                      className="journal-cancel-button"
                      disabled={isDeleting}
                      onClick={() => setDeletingId(null)}
                      type="button"
                    >
                      Keep entry
                    </button>
                  </div>
                ) : (
                  <div className="journal-entry-actions">
                    <button
                      className="journal-edit-button"
                      disabled={isSaving || isDeleting}
                      onClick={() => handleEdit(entry)}
                      type="button"
                    >
                      Edit
                    </button>
                    <button
                      className="journal-delete-button"
                      disabled={isSaving || isDeleting}
                      onClick={() => setDeletingId(entry.id)}
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
