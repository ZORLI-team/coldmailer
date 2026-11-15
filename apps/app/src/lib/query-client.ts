/**
 * React Query's client for the whole app. Only a failure the API marks
 * retryable is retried, once; a refusal or a missing page is shown at once.
 */
import { isApiError } from "@ce/client";
import { QueryClient } from "@tanstack/react-query";

export function createQueryClient(): QueryClient {
  return new QueryClient({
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
