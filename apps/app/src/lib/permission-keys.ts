/**
 * A refusal because the member's role holds none of the app's permission
 * keys (`auth.forbidden` with the reason `no_permission_keys`, CR-123,
 * FLOW-7): the organisation has not added the keys in BuildBase, or this
 * role was granted none. The query client reports it once per refusal; the
 * shell's notice (`components/layout/permission-keys-notice.tsx`) says what
 * an admin must do, instead of each screen showing a bare "not allowed".
 */
import { isApiError } from "@ce/client";

const EVENT = "ce:permission-keys-missing";

export const NO_PERMISSION_KEYS = "no_permission_keys";

/** True for a refusal that names missing permission keys. */
export function missingKeys(error: unknown): boolean {
  return isApiError(error, "auth.forbidden") && error.details["reason"] === NO_PERMISSION_KEYS;
}

export function reportMissingKeys(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onMissingKeys(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener(EVENT, listener);
  };
}
