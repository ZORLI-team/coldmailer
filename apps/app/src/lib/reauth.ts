/**
 * Confirming a sign-in again for a sensitive action (AC-F011-4). When the API
 * answers `auth.recent_sign_in_required`, the person is still signed in to
 * BuildBase, so the app sends them through BuildBase's hosted sign-in once more
 * (usually a single click, or none) and back to the page they were on, instead
 * of only showing an error. At most once a minute, so a refusal never loops.
 */
import { REAUTH_QUIET_SECONDS } from "@ce/core/constants";

const EVENT = "ce:recent-sign-in-required";
const MS_PER_SECOND = 1000;
const QUIET_MS = REAUTH_QUIET_SECONDS * MS_PER_SECOND;
let last = 0;

export const RECENT_SIGN_IN_CODE = "auth.recent_sign_in_required";

export function requestReauth(now: number = Date.now()): void {
  if (now - last < QUIET_MS) return;
  last = now;
  window.dispatchEvent(new Event(EVENT));
}

export function onReauth(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener(EVENT, listener);
  };
}
