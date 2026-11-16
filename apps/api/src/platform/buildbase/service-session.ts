/**
 * The service credential for background work (AC-F011-3): the org API token
 * itself, sent as `Authorization: Bearer <orgId>:<secret>`, exactly as
 * `@buildbase/sdk/server`'s `createServerClient` sends it. BuildBase has no
 * org-token-for-session exchange (`POST /api/v1/auth/service-session`
 * answers 401 even for a valid token, checked 2026-11-16; CR-009), so there
 * is nothing to buy or renew, and never a person's session.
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
}

const cached = new Map<string, ServiceSession>();
const pending = new Map<string, Promise<ServiceSession>>();

/** Forgets every cached service credential (tests; a refusal; a new org API token). */
export function forgetServiceSessions(): void {
  cached.clear();
  pending.clear();
}

/** The headers a background call to BuildBase carries: the org API token as the Bearer. */
export function serviceHeaders(session: ServiceSession): Record<string, string> {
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
  const { apiToken, now, account } = options;
  const lifetime = SESSION_CACHE_SECONDS * MS_PER_SECOND;

  async function readToken(): Promise<ServiceSession> {
    try {
      const session: ServiceSession = Object.freeze({
        kind: "service",
        apiToken: await apiToken(),
        expiresAt: now() + lifetime,
      });
      cached.set(account, session);
      return session;
    } finally {
      pending.delete(account);
    }
  }

  return Object.freeze({
    current() {
      const session = cached.get(account);
      if (session !== undefined && session.expiresAt > now()) return Promise.resolve(session);
      const running = pending.get(account) ?? readToken();
      pending.set(account, running);
      return running;
    },
  } satisfies ServiceSessions);
}
