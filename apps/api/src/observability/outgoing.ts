/**
 * Outgoing calls carry the correlation id (AC-F006-1): a `fetch` wrapped with
 * `correlatedFetch` adds `X-Correlation-Id` to every request it sends, unless
 * the caller set one. Adapters (packages/adapters) receive this fetch, so the
 * id of the request, event chain or job that made the call goes with it.
 */
import { CORRELATION_HEADER } from "../http/middleware/correlation.ts";

export type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const globalFetch: Fetch = (input, init) => fetch(input, init);

export function correlatedFetch(correlationId: string, fetchImpl: Fetch = globalFetch): Fetch {
  return (input, init) => {
    const request = new Request(input, init);
    if (!request.headers.has(CORRELATION_HEADER))
      request.headers.set(CORRELATION_HEADER, correlationId);
    return fetchImpl(request);
  };
}
