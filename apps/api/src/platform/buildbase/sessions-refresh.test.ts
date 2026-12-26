import { SESSION_STALE_GRACE_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import type { BuildBaseHttp } from "./http.ts";
import type { SessionCache, SessionEntry } from "./session-cache.ts";
import { createSessions } from "./sessions.ts";

const NOW = 1_800_000_000_000;
const STALE = NOW - 24 * 60 * 60 * 1000;
const user = { id: "usr_1", email: "fran@example.test" };
const kvRefused = () => Promise.reject(new Error("KV PUT failed: 429 Too Many Requests"));

function refusingCache(entry: SessionEntry | null): SessionCache {
  return {
    read: () => Promise.resolve(entry),
    write: kvRefused,
    clear: () => Promise.resolve(),
    readAccess: () => Promise.resolve(null),
    writeAccess: kvRefused,
    isFresh: (checkedAt) => checkedAt === NOW,
  };
}

const http = {
  exchangeCode: () => Promise.resolve("ses_1"),
  profile: () => Promise.resolve({ _id: user.id, email: user.email }),
  permissions: () =>
    Promise.resolve({ role: "admin", isOwner: true, permissions: ["resources.read"] }),
} as unknown as BuildBaseHttp;

describe("refreshing the session cache when KV refuses a write", () => {
  it("AC-F011-2 a stale session is still checked with BuildBase and the request goes on", async () => {
    const sessions = createSessions({
      http,
      cache: refusingCache({ user, signedInAt: STALE, checkedAt: STALE }),
      now: () => NOW,
    });
    await expect(sessions.validate("ses_1")).resolves.toEqual({
      sessionId: "ses_1",
      user,
      signedInAt: STALE,
    });
  });

  it("AC-F011-2 what a member may do is still answered", async () => {
    const sessions = createSessions({ http, cache: refusingCache(null), now: () => NOW });
    await expect(
      sessions.access({ sessionId: "ses_1", user, signedInAt: null }, "ws_1"),
    ).resolves.toEqual({ role: "admin", isOwner: true, permissions: ["resources.read"] });
  });

  it("AC-F011-4 signing in still fails when the sign-in time cannot be kept", async () => {
    const sessions = createSessions({ http, cache: refusingCache(null), now: () => NOW });
    await expect(sessions.start("code", "secret")).rejects.toThrow(/429/);
  });
});

describe("a session while BuildBase cannot be reached", () => {
  const down = (code: typeof CORE_ERRORS.unavailable | typeof CORE_ERRORS.signedOut) =>
    ({
      profile: () => Promise.reject(new AppError(code)),
    }) as unknown as BuildBaseHttp;
  const cacheWith = (checkedAt: number): SessionCache => ({
    ...refusingCache({ user, signedInAt: null, checkedAt }),
    write: () => Promise.resolve(),
    clear: () => Promise.resolve(),
  });
  const graceMs = SESSION_STALE_GRACE_SECONDS * 1000;

  it("CR-123 API-2 keeps working for a session BuildBase confirmed within the grace period", async () => {
    const sessions = createSessions({
      http: down(CORE_ERRORS.unavailable),
      cache: cacheWith(NOW - graceMs + 1000),
      now: () => NOW,
    });
    await expect(sessions.validate("ses_1")).resolves.toMatchObject({ user });
  });

  it("CR-123 API-2 refuses once the grace period passed, and at once when BuildBase signs the person out", async () => {
    const stale = createSessions({
      http: down(CORE_ERRORS.unavailable),
      cache: cacheWith(NOW - graceMs - 1000),
      now: () => NOW,
    });
    await expect(stale.validate("ses_1")).rejects.toMatchObject({ code: "dependency.unavailable" });
    const refused = createSessions({
      http: down(CORE_ERRORS.signedOut),
      cache: cacheWith(NOW - 1000 * 120),
      now: () => NOW,
    });
    await expect(refused.validate("ses_1")).rejects.toMatchObject({ code: "auth.signed_out" });
  });

  it("CR-223 what a member may do is trusted for the same grace period, and no longer", async () => {
    const access = { role: "admin", isOwner: true, permissions: ["resources.read"] };
    const session = { sessionId: "ses_1", user, signedInAt: null };
    const allowed = (checkedAt: number, code: Parameters<typeof down>[0]) =>
      createSessions({
        http: { permissions: () => Promise.reject(new AppError(code)) } as unknown as BuildBaseHttp,
        cache: {
          ...cacheWith(checkedAt),
          readAccess: () => Promise.resolve({ access, checkedAt }),
        },
        now: () => NOW,
      }).access(session, "ws_1");
    const { unavailable, signedOut } = CORE_ERRORS;
    await expect(allowed(NOW - graceMs + 1000, unavailable)).resolves.toEqual(access);
    const late = allowed(NOW - graceMs - 1000, unavailable);
    await expect(late).rejects.toMatchObject({ code: "dependency.unavailable" });
    const refused = allowed(NOW - graceMs + 1000, signedOut);
    await expect(refused).rejects.toMatchObject({ code: "auth.signed_out" });
  });
});

describe("reads in flight", () => {
  it("CR-139 calls within one request share a read; another request never awaits it", async () => {
    let reads = 0;
    const counting = {
      profile: () => {
        reads += 1;
        return Promise.resolve({ _id: user.id, email: user.email });
      },
    } as unknown as BuildBaseHttp;
    const options = { http: counting, cache: refusingCache(null), now: () => NOW };
    const one = createSessions(options);
    await Promise.all([one.validate("ses_1"), one.validate("ses_1")]);
    expect(reads).toBe(1);
    const other = createSessions(options);
    await Promise.all([one.validate("ses_1"), other.validate("ses_1")]);
    expect(reads).toBe(3);
  });
});
