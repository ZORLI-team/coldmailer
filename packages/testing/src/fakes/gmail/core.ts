/** What the fake Gmail's routes share, and Google's error bodies. */
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Clock } from "../../clock/index.ts";
import type { GoogleSigner } from "./google-jwt.ts";
import type { GmailWorld } from "./state.ts";
import type { TokenStore } from "./tokens.ts";

/** A scripted failure of the next Gmail API calls: 401, 403, 429, 500 or 503. */
export interface ScriptedFailure {
  status: 401 | 403 | 429 | 500 | 503;
  left: number;
  /** Google's reason in the error body, such as `userRateLimitExceeded`. */
  reason?: string | undefined;
}

export interface GmailCore {
  readonly world: GmailWorld;
  readonly tokens: TokenStore;
  readonly signer: GoogleSigner;
  readonly clock: Clock;
  readonly failures: ScriptedFailure[];
  /** When set, the next consent screen is declined (`error=access_denied`). */
  declineConsent: boolean;
}

const STATUS_NAMES: Record<number, string> = {
  400: "INVALID_ARGUMENT",
  401: "UNAUTHENTICATED",
  403: "PERMISSION_DENIED",
  404: "NOT_FOUND",
  429: "RESOURCE_EXHAUSTED",
  500: "INTERNAL",
  503: "UNAVAILABLE",
};

/** Google's JSON error body for its REST APIs. */
export function googleError(
  c: Context,
  status: ContentfulStatusCode,
  message: string,
  reason = STATUS_NAMES[status] ?? "unknown",
) {
  return c.json(
    {
      error: {
        code: status,
        message,
        errors: [{ message, domain: "global", reason }],
        status: STATUS_NAMES[status] ?? "UNKNOWN",
      },
    },
    status,
  );
}

/** Takes the next scripted failure, if any. */
export function takeFailure(core: GmailCore): ScriptedFailure | null {
  const next = core.failures[0];
  if (!next) return null;
  next.left -= 1;
  if (next.left <= 0) core.failures.shift();
  return next;
}
