/**
 * Whether a form holds something not saved yet (CR-139): it differs from
 * what it opened with, and was not just sent to be saved, so the save's own
 * navigation is not asked about. A refused save saved nothing, so leaving
 * asks again.
 */
import { useState } from "react";

export function useUnsavedDraft(draft: unknown, first: unknown, error: unknown) {
  const [submitted, setSubmitted] = useState<string | null>(null);
  const now = JSON.stringify(draft);
  const changed = now !== JSON.stringify(first);
  return {
    changed,
    dirty: changed && ((error ?? null) !== null || now !== submitted),
    /** Called as the form is sent. */
    submit: () => {
      setSubmitted(now);
    },
  };
}
