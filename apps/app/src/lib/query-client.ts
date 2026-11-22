/**
 * React Query's client for the whole app. Only a failure the API marks
 * retryable is retried, once; a refusal or a missing page is shown at once.
 */
import { isApiError } from "@ce/client";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { RECENT_SIGN_IN_CODE, requestReauth } from "./reauth.ts";

/** A sensitive action refused for an old sign-in starts a fresh one (lib/reauth.ts). */
function onError(error: unknown): void {
  if (isApiError(error) && error.code === RECENT_SIGN_IN_CODE) requestReauth();
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: (failures, error) => failures === 0 && isApiError(error) && error.retryable,
      },
      mutations: { retry: false },
    },
  });
}

/** Start-up reads that a workspace switch does not change. */
export const START_UP_QUERIES: ReadonlySet<string> = new Set(["app-config", "getConfig"]);
