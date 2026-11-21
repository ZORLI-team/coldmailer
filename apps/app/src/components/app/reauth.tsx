/**
 * Listens for `requestReauth` (lib/reauth.ts) and starts BuildBase's hosted
 * sign-in, keeping the current page to return to (AC-F015-3). The API's new
 * session then counts as a recent sign-in for sensitive actions. At most once
 * every REAUTH_QUIET_SECONDS, so a refusal never loops. Loaded lazily, to keep
 * the constants table out of the app's initial JavaScript.
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { REAUTH_QUIET_SECONDS } from "@ce/core/constants";
import { useEffect } from "react";
import { pendingRedirect } from "../../lib/pending-redirect.ts";
import { onReauth } from "../../lib/reauth.ts";

const MS_PER_SECOND = 1000;
let last = 0;

/** True when a fresh sign-in may start now; false within the quiet time of the last one. */
export function reauthAllowed(now: number): boolean {
  if (now - last < REAUTH_QUIET_SECONDS * MS_PER_SECOND) return false;
  last = now;
  return true;
}

export default function ReauthOnRequest() {
  const { signIn } = useSaaSAuth();
  useEffect(
    () =>
      onReauth(() => {
        if (!reauthAllowed(Date.now())) return;
        pendingRedirect.save(`${window.location.pathname}${window.location.search}`);
        void signIn();
      }),
    [signIn],
  );
  return null;
}
