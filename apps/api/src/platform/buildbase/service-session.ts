/**
 * The service session for background work (AC-F011-3): bought from BuildBase
 * with the org API token (the org-token exchange, CR-009), never a person's
 * session. It is cached in this isolate's memory, not in KV, because it is a
 * credential; it is renewed once less than SESSION_CACHE_SECONDS of it is
 * left, so no caller holds one that ends while it works. Callers asking at
 * the same time share one exchange.
 */
import { SESSION_CACHE_SECONDS } from "@ce/core/constants";
import type { BuildBaseHttp, ServiceSessionGrant } from "./http.ts";

const MS_PER_SECOND = 1000;

/** A session that belongs to the organisation, not to a person. */
export interface ServiceSession {
  readonly kind: "service";
  readonly sessionId: string;
  readonly expiresAt: number;
}

export interface ServiceSessions {
  /** A live service session, from the cache or a fresh exchange. */
  current(): Promise<ServiceSession>;
}

export interface ServiceSessionOptions {
  http: BuildBaseHttp;
  /** The org API token, read from the vault only when an exchange is needed. */
  apiToken: () => Promise<string>;
  now: () => number;
  /** Which organisation the session is for: the cache key. */
  account: string;
}

const cached = new Map<string, ServiceSession>();
const pending = new Map<string, Promise<ServiceSession>>();

/** Forgets every cached service session (tests; a new org API token). */
export function forgetServiceSessions(): void {
  cached.clear();
  pending.clear();
}

function asService(grant: ServiceSessionGrant): ServiceSession {
  return Object.freeze({ kind: "service", sessionId: grant.sessionId, expiresAt: grant.expiresAt });
}

export function createServiceSessions(options: ServiceSessionOptions): ServiceSessions {
  const { http, apiToken, now, account } = options;
  const margin = SESSION_CACHE_SECONDS * MS_PER_SECOND;

  async function exchange(): Promise<ServiceSession> {
    try {
      const session = asService(await http.serviceSession(await apiToken()));
      cached.set(account, session);
      return session;
    } finally {
      pending.delete(account);
    }
  }

  return Object.freeze({
    current() {
      const session = cached.get(account);
      if (session !== undefined && session.expiresAt - now() > margin)
        return Promise.resolve(session);
      const running = pending.get(account) ?? exchange();
      pending.set(account, running);
      return running;
    },
  } satisfies ServiceSessions);
}
