"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { saveReflection } from "@/app/reflections/actions";
import { REFLECTION_PROMPTS, type ReflectionField, type ReflectionSubmissionResult } from "@/lib/reflections/contracts";
import { validateReflectionInput } from "@/lib/reflections/validation";
import styles from "./reflections.module.css";

const EMPTY: Record<ReflectionField, string> = {
  situation: "", facts: "", assumptions: "", perspective: "", next_step: "",
};

export function ReloadReflections() {
  const router = useRouter();
  return <button className={styles.secondary} onClick={() => router.refresh()} type="button">Try loading again</button>;
}

export function ReflectionForm() {
  const router = useRouter();
  const [answers, setAnswers] = useState({ ...EMPTY });
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ReflectionSubmissionResult | null>(null);
  const [transportError, setTransportError] = useState("");
  const fieldErrors = result && !result.ok ? result.error.fieldErrors : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setTransportError("");
    setResult(null);
    const validated = validateReflectionInput(answers);
    if (!validated.ok) { setResult(validated); return; }
    setPending(true);
    try {
      const response = await saveReflection(validated.data);
      setResult(response);
      if (response.ok) {
        setAnswers({ ...EMPTY });
        if (response.refreshRequired) router.refresh();
      }
    } catch {
      setTransportError("We could not confirm the save. Your answers are still here. Check your saved reflections before retrying.");
    } finally { setPending(false); }
  }

  return (
    <section className={styles.panel} aria-labelledby="reflection-form-title">
      <p className="eyebrow">Pause and find perspective</p>
      <h2 id="reflection-form-title">Separate what happened from what it might mean</h2>
      <p className={styles.intro}>Work through the prompts at your own pace. The first three answers are required. Completed reflections are saved privately and are read-only, so review your answers before saving.</p>
      <form onSubmit={submit} noValidate>
        <fieldset className={styles.fields} disabled={pending}>
          <legend className={styles.srOnly}>Guided reflection answers</legend>
          {REFLECTION_PROMPTS.map((prompt, index) => (
            <div className={styles.prompt} key={prompt.name}>
              <label htmlFor={`reflection-${prompt.name}`}>
                <span className={styles.step}>{index + 1}</span> {prompt.label}{!prompt.required && <span className={styles.optional}> (optional)</span>}
              </label>
              <p id={`${prompt.name}-help`} className={styles.help}>{prompt.help}</p>
              <textarea
                id={`reflection-${prompt.name}`} name={prompt.name} rows={4}
                value={answers[prompt.name]} required={prompt.required}
                aria-invalid={Boolean(fieldErrors?.[prompt.name])}
                aria-describedby={`${prompt.name}-help${fieldErrors?.[prompt.name] ? ` ${prompt.name}-error` : ""}`}
                onChange={event => setAnswers(current => ({ ...current, [prompt.name]: event.target.value }))}
              />
              {fieldErrors?.[prompt.name] && <p id={`${prompt.name}-error`} className={styles.error}>{fieldErrors[prompt.name]}</p>}
            </div>
          ))}
          <button className="button button-primary" type="submit" disabled={pending}>{pending ? "Saving reflection…" : "Complete and save reflection"}</button>
        </fieldset>
        {result && !result.ok && (
          <div className={styles.feedbackError} role="alert">
            <p>{result.error.message}</p>
            {result.error.code === "AUTH_REQUIRED" && <Link href="/login?next=%2Freflections">Sign in to save your reflection</Link>}
          </div>
        )}
        {transportError && <p className={styles.feedbackError} role="alert">{transportError}</p>}
        {result?.ok && (
          <div className={styles.feedback} role="status" aria-live="polite">
            <p>Your completed reflection was saved.</p>
            <Link href={`/reflections/${encodeURIComponent(result.reflection.id)}`}>Read your saved reflection</Link>
          </div>
        )}
      </form>
    </section>
  );
}
