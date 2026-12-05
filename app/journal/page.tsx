
import { AppShell } from "@/app/components/app-shell";
import { JournalForm } from "@/app/journal/journal-form";
import { requireUser } from "@/lib/auth/require-user";
import {
  getJournalEntries,
  JournalReadError,
} from "@/lib/journal/server";
import type { JournalEntry } from "@/lib/journal/contracts";

export const dynamic = "force-dynamic";

export default async function JournalPage() {
  const user = await requireUser("/journal");

  let entries: JournalEntry[] = [];
  let loadError: string | null = null;

  try {
    entries = await getJournalEntries();
  } catch (error) {
    loadError =
      error instanceof JournalReadError
        ? error.message
        : "We could not load your journal entries. Please try again.";
  }

  return (
    <AppShell activePage="journal" email={user.email}>
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-date">YOUR PRACTICES</p>
          <h1>Journal</h1>
          <p className="dashboard-intro">
            A quiet place to put your thoughts into words.
          </p>
        </div>
      </div>

      <JournalForm
        initialEntries={entries}
        loadError={loadError}
      />
    </AppShell>
  );
}
