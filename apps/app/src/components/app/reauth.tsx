/**
 * Listens for `requestReauth` (lib/reauth.ts) and starts BuildBase's hosted
 * sign-in, keeping the current page to return to (AC-F015-3). The API's new
 * session then counts as a recent sign-in for sensitive actions.
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { useEffect } from "react";
import { pendingRedirect } from "../../lib/pending-redirect.ts";
import { onReauth } from "../../lib/reauth.ts";

export function ReauthOnRequest() {
  const { signIn } = useSaaSAuth();
  useEffect(
    () =>
      onReauth(() => {
        pendingRedirect.save(`${window.location.pathname}${window.location.search}`);
        void signIn();
      }),
    [signIn],
  );
  return null;
}
