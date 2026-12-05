import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/app/components/app-shell";
import { requireUser } from "@/lib/auth/require-user";
import { getReflections, ReflectionReadError } from "@/lib/reflections/server";
import { REFLECTION_PAGE_SIZE, type ReflectionHistory } from "@/lib/reflections/contracts";
import { ReflectionForm, ReloadReflections } from "./reflection-form";
import { ReflectionDate } from "./reflection-date";
import styles from "./reflections.module.css";

export const dynamic = "force-dynamic";

export default async function ReflectionsPage({ searchParams }: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const user = await requireUser("/reflections");
  const params = await searchParams;
  const rawPage = params.page ?? "1";
  const page = typeof rawPage === "string" && /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : NaN;
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(page * REFLECTION_PAGE_SIZE)) notFound();
  let history: ReflectionHistory | null = null;
  let loadError: ReflectionReadError | null = null;
  try { history = await getReflections(page); }
  catch (error) {
    if (!(error instanceof ReflectionReadError)) throw error;
    loadError = error;
  }

  return (
    <AppShell activePage="reflections" email={user.email}>
      <div className="dashboard-heading"><div>
        <p className="dashboard-date">A moment of perspective</p>
        <h1>Guided reflection</h1>
        <p className="dashboard-intro">Notice the facts, explore your assumptions, and choose how you want to respond.</p>
      </div></div>
      <div className={styles.layout}>
        <ReflectionForm />
        <section className={styles.panel} aria-labelledby="saved-reflections-title" id="saved-reflections">
          <p className="eyebrow">Return to your perspective</p>
          <h2 id="saved-reflections-title">Saved reflections</h2>
          {loadError ? (
            <div className={styles.feedbackError} role="alert">
              <p>{loadError.message}</p>
              {loadError.code === "AUTH_REQUIRED" ? <Link href="/login?next=%2Freflections">Sign in again</Link> : <ReloadReflections />}
            </div>
          ) : history && history.entries.length ? (
            <>
              <p className={styles.help}>{history.total} completed {history.total === 1 ? "reflection" : "reflections"}</p>
              <ul className={styles.history}>
                {history.entries.map(entry => (
                  <li key={entry.id}>
                    <Link href={`/reflections/${encodeURIComponent(entry.id)}`}>{entry.situation.length > 120 ? `${entry.situation.slice(0, 120)}…` : entry.situation}</Link>
                    <ReflectionDate value={entry.created_at} />
                  </li>
                ))}
              </ul>
            </>
          ) : <p className={styles.intro}>{page === 1 ? "No completed reflections yet. Your first reflection will appear here after you save it." : "There are no reflections on this page."}</p>}
          {history && (page > 1 || page * history.pageSize < history.total) && (
            <nav className={styles.pagination} aria-label="Reflection history pages">
              {page > 1 && <Link href={`/reflections?page=${page - 1}`}>Newer reflections</Link>}
              <span>Page {page}</span>
              {page * history.pageSize < history.total && <Link href={`/reflections?page=${page + 1}`}>Older reflections</Link>}
            </nav>
          )}
        </section>
      </div>
    </AppShell>
  );
}
