/**
 * The service credential for background work (AC-F011-3). The org API token
 * is swapped for a BuildBase session at `POST /api/v1/public/token/exchange`
 * (the SDK README's "Server-Side (REST API)" path) and that session is sent
 * as `x-session-id`: on 2026-11-20 staging's live BuildBase refused the token
 * sent directly as `Authorization: Bearer` on `/api/v1/public/workspaces`, so
 * no workspace could be provisioned. Without an exchange (tests, or a server
 * with no such route) the token itself is the Bearer, as before (CR-065).
 * Never a person's session.
 *
 * The token is read from the vault and kept in this isolate's memory for
 * SESSION_CACHE_SECONDS, never in KV; callers asking at the same time share
 * one vault read. When BuildBase refuses it, `serviceCallRefused` forgets it,
 * so a token saved again on the setup page is read on the next call.
 */
import { SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { BUILDBASE_ERRORS } from "./errors.ts";

const MS_PER_SECOND = 1000;

/** The organisation's own credential, not a person's session. */
export interface ServiceSession {
  readonly kind: "service";
  /** The org API token (`<orgId>:<secret>`). Never logged or returned. */
  readonly apiToken: string;
  /**
   * The session BuildBase gave for the token at `POST /api/v1/public/token/exchange`
   * (the SDK's documented server-side path), sent as `x-session-id`. Absent when no
   * exchange is configured or the server has no such route: the token is then the Bearer.
   */
  readonly sessionId?: string;
  /** When this isolate reads the token from the vault again. */
  readonly expiresAt: number;
}

export interface ServiceSessions {
  /** The service credential, from this isolate's memory or the vault. */
  current(): Promise<ServiceSession>;
}

export interface ServiceSessionOptions {
  /** The org API token, read from the vault only when the memory copy is missing or old. */
  apiToken: () => Promise<string>;
  now: () => number;
  /** Which organisation the credential is for: the cache key. */
  account: string;
  /** Swaps the token for a BuildBase session id; null when the server has no exchange route. */
  exchange?: (apiToken: string) => Promise<string | null>;
}

/**
 * Settled credentials only: plain data, safe to share across requests in an isolate.
 * A promise still running is never shared across requests (see `createServiceSessions`):
 * Workers refuses I/O started for one request being awaited by another.
 */
const cached = new Map<string, ServiceSession>();

/** Forgets every cached service credential (tests; a refusal; a new org API token). */
export function forgetServiceSessions(): void {
  cached.clear();
}

/** The headers a background call to BuildBase carries: the org API token as the Bearer. */
export function serviceHeaders(session: ServiceSession): Record<string, string> {
  if (session.sessionId !== undefined) return { "x-session-id": session.sessionId };
  return { authorization: `Bearer ${session.apiToken}` };
}

/**
 * BuildBase refused the org API token on a background call (401): the token
 * is wrong or revoked, or the route does not take org tokens (CR-009). The
 * cached token is forgotten. Permanent, so a job does not retry it forever.
 */
export function serviceCallRefused(check: string, status: number): AppError {
  forgetServiceSessions();
  return new AppError(BUILDBASE_ERRORS.apiTokenRefused, {
    details: { service: "buildbase", check, status },
  });
}

export function createServiceSessions(options: ServiceSessionOptions): ServiceSessions {
  const { apiToken, now, account, exchange } = options;
  const lifetime = SESSION_CACHE_SECONDS * MS_PER_SECOND;
  // Per instance, so per request: callers of one request share one read, never another request's.
  let pending: Promise<ServiceSession> | undefined;

  async function readToken(): Promise<ServiceSession> {
    try {
      const token = await apiToken();
      const sessionId = exchange === undefined ? null : await exchange(token);
      const session: ServiceSession = Object.freeze({
        kind: "service",
        apiToken: token,
        ...(sessionId === null ? {} : { sessionId }),
        expiresAt: now() + lifetime,
      });
      cached.set(account, session);
      return session;
    } finally {
      pending = undefined;
    }
  }

  return Object.freeze({
    current() {
      const session = cached.get(account);
      if (session !== undefined && session.expiresAt > now()) return Promise.resolve(session);
      pending ??= readToken();
      return pending;
    },
  } satisfies ServiceSessions);
}
