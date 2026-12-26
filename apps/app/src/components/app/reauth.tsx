/**
 * Listens for `requestReauth` (lib/reauth.ts) and starts BuildBase's hosted
 * sign-in, keeping the current page to return to (AC-F015-3), for a
 * sensitive action that needs a recent sign-in or a session that ended
 * (CR-123, FLOW-4). The API's new
 * session then counts as a recent sign-in for sensitive actions. At most once
 * every REAUTH_QUIET_SECONDS, so a refusal never loops. Loaded lazily, to keep
 * the constants table out of the app's initial JavaScript.
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { REAUTH_QUIET_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { useEffect, useRef } from "react";
import { pendingRedirect } from "../../lib/pending-redirect.ts";
import { onReauth } from "../../lib/reauth.ts";
import { signInFailure } from "../../lib/sign-in-failure.ts";

const KEY = "ce-reauth-at";

/**
 * True when a fresh sign-in may start now; false within the quiet time of the
 * last one. Kept in the tab, not in memory: signing in leaves the page, and a
 * browser that keeps no cookie would otherwise go round for ever (CR-225).
 */
export function reauthAllowed(now: number): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(KEY) ?? 0);
    if (now - last < REAUTH_QUIET_SECONDS * MS_PER_SECOND) return false;
    window.sessionStorage.setItem(KEY, String(now));
    return true;
  } catch {
    // Without storage a loop cannot be told: the screens say that the session ended.
    return false;
  }
}

export default function ReauthOnRequest() {
  const { signIn, isAuthenticated } = useSaaSAuth();
  // Signed out on purpose (or not yet signed in), the app's own guard sends
  // people to the sign-in page; only an ended session is sent from here.
  const signedIn = useRef(isAuthenticated);
  signedIn.current = isAuthenticated;
  useEffect(
    () =>
      onReauth(() => {
        // Never on top of a sign-in that just failed: the sign-in page explains it (CR-117).
        if (!signedIn.current || signInFailure.current() !== null) return;
        if (!reauthAllowed(Date.now())) return;
        pendingRedirect.save(`${window.location.pathname}${window.location.search}`);
        void signIn();
      }),
    [signIn],
  );
  return null;
}
