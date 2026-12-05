import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/app/components/app-shell";
import { requireUser } from "@/lib/auth/require-user";
import { getReflection, ReflectionReadError } from "@/lib/reflections/server";
import { REFLECTION_PROMPTS, type SavedReflection } from "@/lib/reflections/contracts";
import { ReflectionDate } from "../reflection-date";
import { ReloadReflections } from "../reflection-form";
import styles from "../reflections.module.css";

export const dynamic = "force-dynamic";

export default async function ReflectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/reflections/${encodeURIComponent(id)}`);
  let reflection: SavedReflection | null = null;
  let loadError: ReflectionReadError | null = null;
  try { reflection = await getReflection(id); }
  catch (error) {
    if (!(error instanceof ReflectionReadError)) throw error;
    loadError = error;
  }
  // Foreign and nonexistent IDs have the same outcome; loading failures are not 404s.
  if (!loadError && !reflection) notFound();
  return (
    <AppShell activePage="reflections" email={user.email}>
      <div className="dashboard-heading"><div>
        <p className="dashboard-date">Your saved perspective</p>
        <h1>Completed reflection</h1>
        <Link href="/reflections">Back to guided reflections</Link>
      </div></div>
      <article className={`${styles.panel} ${styles.detail}`}>
        {loadError ? (
          <div className={styles.feedbackError} role="alert">
            <p>{loadError.message}</p>
            {loadError.code === "AUTH_REQUIRED" ? <Link href={`/login?next=${encodeURIComponent(`/reflections/${id}`)}`}>Sign in again</Link> : <ReloadReflections />}
          </div>
        ) : reflection && (
          <>
            <p className={styles.help}>Saved <ReflectionDate value={reflection.created_at} /></p>
            {REFLECTION_PROMPTS.map(prompt => (
              <section className={styles.answer} key={prompt.name}>
                <h2>{prompt.label}</h2>
                <p>{reflection[prompt.name] ?? "Not added"}</p>
              </section>
            ))}
            <Link href="/reflections">Begin another reflection</Link>
          </>
        )}
      </article>
    </AppShell>
  );
}
