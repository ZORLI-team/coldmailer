/**
 * Outgoing calls carry the correlation id (AC-F006-1): a `fetch` wrapped with
 * `correlatedFetch` adds `X-Correlation-Id` to every request it sends, unless
 * the caller set one. Adapters (packages/adapters) receive this fetch, so the
 * id of the request, event chain or job that made the call goes with it.
 */
import { OUTBOUND_HTTP_TIMEOUT_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { CORRELATION_HEADER } from "../http/middleware/correlation.ts";

export type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const globalFetch: Fetch = (input, init) => fetch(input, init);

export function correlatedFetch(correlationId: string, fetchImpl: Fetch = globalFetch): Fetch {
  return timedFetch((input, init) => {
    const request = new Request(input, init);
    if (!request.headers.has(CORRELATION_HEADER))
      request.headers.set(CORRELATION_HEADER, correlationId);
    return fetchImpl(request);
  });
}

/**
 * A fetch that gives up after OUTBOUND_HTTP_TIMEOUT_SECONDS (CR-123, API-2),
 * so a provider that hangs cannot hold a request, a send or a token refresh
 * for ever. A caller's own signal still applies: whichever ends first.
 */
export function timedFetch(fetchImpl: Fetch): Fetch {
  return (input, init) => {
    const timeout = AbortSignal.timeout(OUTBOUND_HTTP_TIMEOUT_SECONDS * MS_PER_SECOND);
    const own = init?.signal ?? (input instanceof Request ? input.signal : null);
    const signal = own === null ? timeout : AbortSignal.any([own, timeout]);
    return fetchImpl(input, { ...init, signal });
  };
}
