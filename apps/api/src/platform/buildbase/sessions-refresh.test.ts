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
