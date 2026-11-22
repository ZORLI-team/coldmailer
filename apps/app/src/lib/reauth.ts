/**
 * Confirming a sign-in again for a sensitive action (AC-F011-4). When the API
 * answers `auth.recent_sign_in_required`, the person is still signed in to
 * BuildBase, so the app sends them through BuildBase's hosted sign-in once more
 * (usually a single click, or none) and back to the page they were on, instead
 * of only showing an error. The same happens when the API answers
 * `auth.signed_out` while the app still thinks someone is signed in: the
 * session ended (it expired, or was signed out elsewhere), and the person
 * signs in again and comes back instead of seeing raw error screens (CR-123,
 * FLOW-4). `ReauthOnRequest` (lazy) listens, checks and throttles.
 */
const EVENT = "ce:recent-sign-in-required";

export const RECENT_SIGN_IN_CODE = "auth.recent_sign_in_required";
export const SIGNED_OUT_CODE = "auth.signed_out";

/** The API refusals that send the person through sign-in again. */
export const SIGN_IN_AGAIN_CODES: ReadonlySet<string> = new Set([
  RECENT_SIGN_IN_CODE,
  SIGNED_OUT_CODE,
]);

export function requestReauth(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onReauth(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener(EVENT, listener);
  };
}
