/**
 * React Query's client for the whole app. Only a failure the API marks
 * retryable is retried, once; a refusal or a missing page is shown at once.
 */
import { isApiError } from "@ce/client";
import { toast } from "@ce/ui";
import { MutationCache, QueryCache, QueryClient, type Query } from "@tanstack/react-query";
import { isPublicPath } from "../config/public-paths.ts";
import { t } from "../messages/index.ts";
import { missingKeys, reportMissingKeys } from "./permission-keys.ts";
import { RECENT_SIGN_IN_CODE, requestReauth, SIGNED_OUT_CODE } from "./reauth.ts";

/**
 * An old sign-in, or an ended session, starts a fresh one (lib/reauth.ts); a
 * refusal for missing permission keys shows the shell's notice
 * (lib/permission-keys.ts).
 */
function onError(error: unknown): void {
  if (isApiError(error, RECENT_SIGN_IN_CODE)) requestReauth();
  // Signed out is expected on the public pages (setup, sign-in); elsewhere the session ended.
  if (isApiError(error, SIGNED_OUT_CODE) && !isPublicPath(window.location.pathname))
    requestReauth();
  if (missingKeys(error)) reportMissingKeys();
}

/** The person may no longer read it, or it is gone. */
const NOT_THEIRS: ReadonlySet<number> = new Set([403, 404]);

/**
 * Reading again what a screen already shows can fail. The screen keeps what
 * it has, with one toast that says it may be out of date (CR-225); what the
 * person may no longer read leaves the screen, which then says why.
 */
function onQueryError(error: unknown, query: Query<unknown, unknown>): void {
  onError(error);
  if (query.state.data === undefined) return;
  if (isApiError(error) && NOT_THEIRS.has(error.status)) query.setState({ data: undefined });
  else toast(t("app.outOfDate"), { id: "out-of-date" });
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({ onError: onQueryError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: (failures, error) => failures === 0 && isApiError(error) && error.retryable,
        // Opening a screen loads it fresh, and the inbox follows live updates, so
        // switching back to the tab refetches nothing (CR-123, PERF-12).
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}

/** Start-up reads that a workspace switch does not change. */
export const START_UP_QUERIES: ReadonlySet<string> = new Set(["app-config", "getConfig"]);
