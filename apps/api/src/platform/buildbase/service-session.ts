/**
 * The service credential for background work (AC-F011-3). The org API token
 * is swapped for a BuildBase session at `POST /api/v1/public/token/exchange`
 * (the HTTP API reference and the SDK README's "Server-Side (REST API)" path)
 * and every background call runs on that session through the SDK's
 * `BuildBase().withSession()`, which sends it as `x-session-id`. The token
 * itself is never sent as a Bearer on `/api/v1/public` routes: the real
 * server refuses that (401, checked 2026-11-16 and 2026-11-21; CR-116), so
 * when the exchange is not there the call fails with `dependency.unavailable`
 * rather than trying the token directly. Never a person's session.
 *
 * The token is read from the vault and kept in this isolate's memory for
 * SESSION_CACHE_SECONDS, never in KV; callers asking at the same time share
 * one vault read. When BuildBase refuses it, `serviceCallRefused` forgets it,
 * so a token saved again on the setup page is read on the next call.
 *
 * Reading the token again does not mean exchanging it again: while the token
 * is unchanged and its session is younger than half of
 * BUILDBASE_SERVICE_SESSION_SECONDS, the same session is kept, so BuildBase
 * is not asked for a new day-long session every minute.
 */
import { BUILDBASE_SERVICE_SESSION_SECONDS, SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { MS_PER_SECOND } from "@ce/core/time";
import { BUILDBASE_ERRORS } from "./errors.ts";

/** A session is used for half its life, so it never ends in the middle of a job. */
const SESSION_REUSE_MS = (BUILDBASE_SERVICE_SESSION_SECONDS * MS_PER_SECOND) / 2;

/** The organisation's own credential, not a person's session. */
export interface ServiceSession {
  readonly kind: "service";
  /** The org API token (`<orgId>:<secret>`). Never logged or returned. */
  readonly apiToken: string;
  /**
   * The session BuildBase gave for the token at `POST /api/v1/public/token/exchange`
   * (the documented server-side path), sent as `x-session-id`. Never logged.
   */
  readonly sessionId: string;
  /** When this isolate reads the token from the vault again. */
  readonly expiresAt: number;
}

/** A cached credential, with when BuildBase gave its session: it is exchanged again once old. */
interface CachedSession extends ServiceSession {
  readonly exchangedAt: number;
  /** Whether it was kept past the first reading of the token, so BuildBase may have ended it since. */
  readonly reused: boolean;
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
  /** Swaps the token for a BuildBase session id (`service-exchange.ts`). */
  exchange: (apiToken: string) => Promise<string>;
}

/**
 * Settled credentials only: plain data, safe to share across requests in an isolate.
 * A promise still running is never shared across requests (see `createServiceSessions`):
 * Workers refuses I/O started for one request being awaited by another.
 */
const cached = new Map<string, CachedSession>();

/** Forgets every cached service credential (tests; a refusal; a new org API token). */
export function forgetServiceSessions(): void {
  cached.clear();
}

/**
 * BuildBase refused the org API token, or the session exchanged for it, on a
 * background call (401): the token is wrong or revoked, or the session ended.
 * The cached token and session are forgotten, so the next call exchanges again.
 * A session kept for longer than SESSION_CACHE_SECONDS may only have ended, so
 * its refusal is retryable (CR-223); a fresh one's is permanent, so a job does
 * not retry it forever.
 */
export function serviceCallRefused(check: string, status: number): AppError {
  const ended = [...cached.values()].some((session) => session.reused);
  forgetServiceSessions();
  return new AppError(ended ? BUILDBASE_ERRORS.sessionEnded : BUILDBASE_ERRORS.apiTokenRefused, {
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
      const previous = cached.get(account);
      const token = await apiToken();
      const reusable =
        previous !== undefined &&
        previous.apiToken === token &&
        now() - previous.exchangedAt < SESSION_REUSE_MS;
      const sessionId = reusable ? previous.sessionId : await exchange(token);
      const session: CachedSession = {
        kind: "service",
        apiToken: token,
        sessionId,
        expiresAt: now() + lifetime,
        exchangedAt: reusable ? previous.exchangedAt : now(),
        reused: reusable,
      };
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
