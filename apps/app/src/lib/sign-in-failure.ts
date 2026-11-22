/**
 * Why the last return from BuildBase's sign-in did not sign anyone in (CR-117),
 * so the sign-in page can say so instead of starting another sign-in. Kept in
 * memory for this page load; the sign-in page clears it when the person
 * presses Try again. Only the API's error code is kept, never a value.
 */
import { isApiError } from "@ce/client";

type Listener = () => void;

let failure: string | null = null;
const listeners = new Set<Listener>();

function notify(): void {
  for (const listener of listeners) listener();
}

export const signInFailure = {
  /** Records the API's refusal of a sign-in code (`verifySignIn`). */
  record: (error: unknown): void => {
    failure = isApiError(error) ? error.code : "auth.sign_in_failed";
    notify();
  },
  clear: (): void => {
    failure = null;
    notify();
  },
  current: (): string | null => failure,
  subscribe: (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
