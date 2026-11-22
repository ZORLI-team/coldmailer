/**
 * Confirming a sign-in again for a sensitive action (AC-F011-4). When the API
 * answers `auth.recent_sign_in_required`, the person is still signed in to
 * BuildBase, so the app sends them through BuildBase's hosted sign-in once more
 * (usually a single click, or none) and back to the page they were on, instead
 * of only showing an error. `ReauthOnRequest` (lazy) listens and throttles.
 */
const EVENT = "ce:recent-sign-in-required";

export const RECENT_SIGN_IN_CODE = "auth.recent_sign_in_required";

export function requestReauth(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onReauth(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener(EVENT, listener);
  };
}
