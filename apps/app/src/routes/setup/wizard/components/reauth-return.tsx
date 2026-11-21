/**
 * A sensitive setup action (saving the webhook secret, the agent client)
 * needs a recent sign-in: the API answers `auth.recent_sign_in_required` and
 * the app sends the person through BuildBase's sign-in again
 * (`components/app/reauth.tsx`). The wizard says so before it leaves, keeps
 * the step in this tab's sessionStorage, and on the way back opens that same
 * step with a note to press the button again (CR-117).
 */
import { Notice, toast } from "@ce/ui";
import { useEffect, useRef } from "react";
import { onReauth } from "../../../../lib/reauth.ts";
import { wt } from "./messages.ts";
import { STEPS, type Place, type StepId } from "./steps.ts";

const KEY = "ce-setup-reauth-step";

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isStep(value: string | null | undefined): value is StepId {
  return STEPS.some((step) => step === value);
}

/** The step the wizard left for a fresh sign-in, once: read and forgotten. */
export function takeReauthStep(): StepId | null {
  const store = storage();
  const value = store?.getItem(KEY);
  store?.removeItem(KEY);
  return isStep(value) ? value : null;
}

/** While a step is open, a recent-sign-in refusal says why it leaves and keeps the step. */
export function useRememberStepOnReauth(place: Place): void {
  const current = useRef<Place>(place);
  useEffect(() => {
    current.current = place;
  }, [place]);
  useEffect(
    () =>
      onReauth(() => {
        const step = current.current;
        if (step === "done") return;
        storage()?.setItem(KEY, step);
        toast(wt("reauth.leaving"));
      }),
    [],
  );
}

/** Shown on the step the wizard came back to after the fresh sign-in. */
export function ReauthNotice() {
  return <Notice title={wt("reauth.title")}>{wt("reauth.text")}</Notice>;
}
