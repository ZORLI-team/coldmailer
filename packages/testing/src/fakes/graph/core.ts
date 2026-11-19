/** What the fake Graph's routes share: its state, Graph's error bodies and the signed-in account. */
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Clock } from "../../clock/index.ts";
import type { GraphAccount, GraphWorld } from "./state.ts";
import type { MicrosoftTokenStore } from "./tokens.ts";

/** A scripted failure of the next Graph calls. */
export interface ScriptedFailure {
  status: 401 | 403 | 429 | 500 | 503;
  left: number;
}

export interface GraphCore {
  readonly world: GraphWorld;
  readonly tokens: MicrosoftTokenStore;
  readonly clock: Clock;
  readonly failures: ScriptedFailure[];
  /** Where subscription validation requests go (the API under test); null skips validation. */
  webhook: ((request: Request) => Promise<Response>) | null;
  /** When set, the next consent screen is declined (`error=access_denied`). */
  declineConsent: boolean;
}

const CODES: Record<number, string> = {
  400: "BadRequest",
  401: "InvalidAuthenticationToken",
  403: "ErrorAccessDenied",
  404: "ErrorItemNotFound",
  410: "SyncStateNotFound",
  429: "ApplicationThrottled",
  500: "InternalServerError",
  503: "ServiceUnavailable",
};

/** Graph's JSON error body: `{ error: { code, message, innerError } }`. */
export function graphError(status: ContentfulStatusCode, message: string): Response {
  return Response.json(
    {
      error: {
        code: CODES[status] ?? "UnknownError",
        message,
        innerError: { "request-id": "fake-request", date: new Date(0).toISOString() },
      },
    },
    { status },
  );
}

/** Takes the next scripted failure, if any. */
export function takeFailure(core: GraphCore): ScriptedFailure | null {
  const next = core.failures[0];
  if (!next) return null;
  next.left -= 1;
  if (next.left <= 0) core.failures.shift();
  return next;
}

/** The account the request's bearer token signs in as, or null. */
export function accountOf(core: GraphCore, authorization: string | undefined): GraphAccount | null {
  const match = /^Bearer (.+)$/.exec(authorization ?? "");
  const address = match?.[1] ? core.tokens.addressOf(match[1]) : null;
  return address === null ? null : (core.world.accounts.get(address) ?? null);
}
