/**
 * Sessions (F-011): a hosted sign-in code becomes a BuildBase session
 * (AC-F011-1); each request trusts a session BuildBase confirmed within
 * SESSION_CACHE_SECONDS and otherwise asks again, and a 401 from BuildBase
 * signs the person out here too (AC-F011-2); sign-ins younger than
 * RECENT_SIGNIN_FOR_SENSITIVE_MINUTES count as recent (AC-F011-4).
 */
import {
  RECENT_SIGNIN_FOR_SENSITIVE_MINUTES,
  SESSION_STALE_GRACE_SECONDS,
} from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { MS_PER_MINUTE, MS_PER_SECOND } from "@ce/core/time";
import type { BuildBaseHttp, BuildBaseProfile } from "./http.ts";
import { memberAccess, type MemberAccess } from "./permissions.ts";
import type { SessionCache, SessionUser } from "./session-cache.ts";

export interface Session {
  /** BuildBase's session id: the cookie's value. Never logged. */
  sessionId: string;
  user: SessionUser;
  /** When the person signed in here; null when that is no longer known. */
  signedInAt: number | null;
}

export interface Sessions {
  /** Swaps a hosted sign-in code for a session and remembers when it happened. */
  start(code: string, clientSecret: string): Promise<Session>;
  /** The session, confirmed with BuildBase at most once per SESSION_CACHE_SECONDS. */
  validate(sessionId: string): Promise<Session>;
  /** What the session's person may do in a BuildBase workspace, cached as long. */
  access(session: Session, workspaceId: string): Promise<MemberAccess>;
  /** Ends the session at BuildBase and forgets it here. */
  end(sessionId: string): Promise<void>;
  isRecent(session: Session): boolean;
}

export interface SessionsOptions {
  http: BuildBaseHttp;
  cache: SessionCache;
  now: () => number;
}

function userOf(profile: BuildBaseProfile): SessionUser {
  return {
    id: profile._id,
    email: profile.email,
    ...(profile.name === undefined ? {} : { name: profile.name }),
  };
}

function isUnavailable(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.unavailable.code;
}

/**
 * BuildBase reads in flight for this request's sessions, by session (and
 * workspace): calls that ask together share one read (CR-123, PERF-5). The
 * map belongs to one `createSessions`, made per request: Workers forbid one
 * request awaiting I/O another request started (CR-139), so nothing is
 * shared across requests; the KV check is what saves BuildBase reads there.
 */
type InFlight = Map<string, Promise<unknown>>;

function once<T>(inFlight: InFlight, key: string, read: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running !== undefined) return running;
  const started = read().finally(() => inFlight.delete(key));
  inFlight.set(key, started);
  return started;
}

function isSignedOut(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.signedOut.code;
}

export function createSessions(options: SessionsOptions): Sessions {
  const { http, cache, now } = options;
  const inFlight: InFlight = new Map();
  const withinGrace = (checkedAt: number) => {
    const age = now() - checkedAt;
    return age >= 0 && age < SESSION_STALE_GRACE_SECONDS * MS_PER_SECOND;
  };

  /**
   * Refreshing a cached check is best effort: requests that arrive together
   * (Test all on Deployment sends nine) rewrite the same key, KV refuses a
   * second write to a key within a second (429), and a missed refresh only
   * means the next request asks BuildBase again. The write at sign-in is not
   * one of these: it keeps when the person signed in (AC-F011-4).
   */
  const refreshed = (write: Promise<void>): Promise<void> => write.catch(() => undefined);

  /** Runs a BuildBase read; a 401 forgets the session here before signing the person out. */
  async function asking<T>(sessionId: string, read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch (error) {
      if (isSignedOut(error)) await cache.clear(sessionId);
      throw error;
    }
  }

  return Object.freeze({
    async start(code, clientSecret) {
      const sessionId = await http.exchangeCode(code, clientSecret);
      const user = userOf(await asking(sessionId, () => http.profile(sessionId)));
      const at = now();
      await cache.write(sessionId, { user, signedInAt: at, checkedAt: at });
      return { sessionId, user, signedInAt: at };
    },
    async validate(sessionId) {
      const cached = await cache.read(sessionId);
      if (cached !== null && cache.isFresh(cached.checkedAt))
        return { sessionId, user: cached.user, signedInAt: cached.signedInAt };
      return once(inFlight, `profile:${sessionId}`, async () => {
        let profile: BuildBaseProfile;
        try {
          profile = await asking(sessionId, () => http.profile(sessionId));
        } catch (error) {
          // BuildBase cannot be reached: a session it confirmed lately keeps working for a while,
          // so an outage does not sign everyone out at once (CR-123, API-2). A refusal still does.
          if (cached !== null && isUnavailable(error) && withinGrace(cached.checkedAt))
            return { sessionId, user: cached.user, signedInAt: cached.signedInAt };
          throw error;
        }
        const user = userOf(profile);
        const signedInAt = cached?.user.id === user.id ? cached.signedInAt : null;
        await refreshed(cache.write(sessionId, { user, signedInAt, checkedAt: now() }));
        return { sessionId, user, signedInAt };
      });
    },
    async access(session, workspaceId) {
      const { sessionId } = session;
      const cached = await cache.readAccess(sessionId, workspaceId);
      if (cached !== null && cache.isFresh(cached.checkedAt)) return cached.access;
      return once(inFlight, `access:${sessionId}:${workspaceId}`, async () => {
        let access: MemberAccess;
        try {
          access = memberAccess(
            await asking(sessionId, () => http.permissions(sessionId, workspaceId)),
          );
        } catch (error) {
          // The same grace as the session's own (CR-223): without it every screen stopped anyway.
          if (cached !== null && isUnavailable(error) && withinGrace(cached.checkedAt))
            return cached.access;
          throw error;
        }
        await refreshed(cache.writeAccess(sessionId, workspaceId, access));
        return access;
      });
    },
    async end(sessionId) {
      try {
        await http.signOut(sessionId);
      } finally {
        await cache.clear(sessionId);
      }
    },
    isRecent(session) {
      if (session.signedInAt === null) return false;
      const age = now() - session.signedInAt;
      return age >= 0 && age <= RECENT_SIGNIN_FOR_SENSITIVE_MINUTES * MS_PER_MINUTE;
    },
  } satisfies Sessions);
}
