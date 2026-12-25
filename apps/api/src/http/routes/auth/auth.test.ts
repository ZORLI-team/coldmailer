// T-014: sign-in and sessions on the Worker, end to end with a fake BuildBase (F-011).
import { SESSION_CACHE_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../fixtures/http.ts";
import { SESSION_COOKIE } from "./cookie.ts";
import { clearSessionCache, cookieValue, useAuthApi } from "./fixtures/auth-api.ts";

const api = useAuthApi();

interface SessionAnswer {
  session: {
    user: { id: string; email: string; name?: string };
    sessionId: string;
    signedInAt: number | null;
    instanceAdmin: boolean;
  };
}

const readSession = (sessionId: string | null) => api.call("/v1/auth/session", sessionId);
const profileChecks = () => api.fake.requestsTo("/api/v1/public/profile").length;

async function kvText(): Promise<string> {
  const listed = await env.CACHE.list();
  const values = await Promise.all(listed.keys.map((key) => env.CACHE.get(key.name)));
  return JSON.stringify([listed.keys, values]);
}

describe("POST /v1/auth/verify", () => {
  it("AC-F011-1 swaps the hosted sign-in code for a session and sets an HttpOnly, Secure, SameSite=Lax cookie", async () => {
    const user = api.fake.addUser({ email: "olive@example.com", name: "Olive Owner" });
    const exchanges = api.fake.requestsTo("/api/v1/auth/token").length;
    const { response, sessionId } = await api.signIn(user);

    expect(response.status).toBe(200);
    const live = [...api.fake.state.sessions.values()].find((s) => s.userId === user._id);
    expect(live?.kind).toBe("user");
    expect(sessionId).toBe(live?.sessionId);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${SESSION_COOKIE}=${sessionId}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain("Domain=");
    const answer = await response.json<SessionAnswer>();
    expect(answer.session).toEqual({
      user: { id: user._id, email: "olive@example.com", name: "Olive Owner" },
      sessionId,
      signedInAt: api.clock.now(),
      instanceAdmin: true,
    });
    // The code was swapped with the client secret setup saved, then the profile read with the new session.
    expect(api.fake.requestsTo("/api/v1/auth/token")).toHaveLength(exchanges + 1);
    expect(api.fake.requestsTo("/profile").filter((r) => r.sessionId === sessionId)).toHaveLength(
      1,
    );
  });

  it("AC-F011-1 refuses a code that is used or unknown, and sets no cookie", async () => {
    const user = api.fake.addUser({ email: "used@example.com" });
    const code = api.fake.issueSignInCode(user._id);
    const verify = (body: unknown) =>
      api.call("/v1/auth/verify", null, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await verify({ code })).status).toBe(200);
    for (const body of [{ code }, { code: "unknown" }]) {
      const refused = await verify(body);
      expect(refused.status).toBe(401);
      expect((await errorOf(refused)).code).toBe("auth.sign_in_failed");
      expect(refused.headers.get("set-cookie")).toBeNull();
    }
    const invalid = await verify({ nope: true });
    expect(invalid.status).toBe(400);
    expect((await errorOf(invalid)).code).toBe("validation.invalid_input");
  });

  it("AC-F011-1 CR-117 a client secret rotated in BuildBase is named, not a failed sign-in to retry", async () => {
    const user = api.fake.addUser({ email: "rotated@example.com" });
    const code = api.fake.issueSignInCode(user._id);
    const saved = api.fake.config.clientSecret;
    api.fake.config.clientSecret = "rotated-in-the-console";
    try {
      const refused = await api.call("/v1/auth/verify", null, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      expect(refused.status).toBe(503);
      const error = await errorOf(refused);
      expect(error.code).toBe("buildbase.client_secret_refused");
      expect(error.message).toContain("SETUP_TOKEN");
      expect(refused.headers.get("set-cookie")).toBeNull();
      expect(JSON.stringify(error)).not.toContain(saved);
    } finally {
      api.fake.config.clientSecret = saved;
    }
  });

  it("AC-F011-1 takes the code only as JSON, so a cross-site form cannot sign someone in", async () => {
    const user = api.fake.addUser({ email: "form@example.com" });
    const response = await api.call("/v1/auth/verify", null, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ code: api.fake.issueSignInCode(user._id) }),
    });
    expect(response.status).toBe(400);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("AC-F011-1 only the first person to sign in after setup becomes instance admin", async () => {
    const first = await api.signIn(api.fake.addUser({ email: "first@example.com" }));
    const second = await api.signIn(api.fake.addUser({ email: "second@example.com" }));
    expect((await first.response.json<SessionAnswer>()).session.instanceAdmin).toBe(true);
    expect((await second.response.json<SessionAnswer>()).session.instanceAdmin).toBe(false);
    const again = await readSession(first.sessionId);
    expect((await again.json<SessionAnswer>()).session.instanceAdmin).toBe(true);
  });

  it("AC-F009-3 D-024 signing in first is not enough: without the setup claim nobody becomes instance admin", async () => {
    const stranger = await api.signIn(api.fake.addUser({ email: "stranger@example.com" }), {
      setupClaim: false,
    });
    expect((await stranger.response.json<SessionAnswer>()).session.instanceAdmin).toBe(false);
    const owner = await api.signIn(api.fake.addUser({ email: "owner@example.com" }));
    const answer = await owner.response.json<SessionAnswer>();
    expect(answer.session.instanceAdmin).toBe(true);
    // The claim is used up: the cookie is cleared with the session cookie set.
    const cookies = owner.response.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith("__Host-ce_setup=;") && c.includes("Max-Age=0"))).toBe(
      true,
    );
    const forged = await api.signIn(api.fake.addUser({ email: "late@example.com" }));
    expect((await forged.response.json<SessionAnswer>()).session.instanceAdmin).toBe(false);
  });

  it("AC-F011-1 never writes the session id or the client secret to logs or KV", async () => {
    const { sessionId } = await api.signIn(api.fake.addUser({ email: "quiet@example.com" }));
    await readSession(sessionId);
    const text = JSON.stringify(api.logs) + (await kvText());
    expect(sessionId).not.toBe("");
    expect(text).not.toContain(sessionId);
    expect(text).not.toContain(api.fake.config.clientSecret);
  });
});

describe("GET /v1/auth/session", () => {
  it("AC-F011-2 checks the session with BuildBase at most once per SESSION_CACHE_SECONDS", async () => {
    const { sessionId } = await api.signIn(api.fake.addUser({ email: "cache@example.com" }));
    const afterSignIn = profileChecks();
    for (let i = 0; i < 3; i += 1) expect((await readSession(sessionId)).status).toBe(200);
    expect(profileChecks()).toBe(afterSignIn);

    api.clock.advance(SESSION_CACHE_SECONDS * MS_PER_SECOND);
    expect((await readSession(sessionId)).status).toBe(200);
    expect((await readSession(sessionId)).status).toBe(200);
    expect(profileChecks()).toBe(afterSignIn + 1);
  });

  it("AC-F011-2 a 401 from BuildBase signs the user out and clears the cookie", async () => {
    const { sessionId } = await api.signIn(api.fake.addUser({ email: "revoked@example.com" }));
    api.fake.revokeSession(sessionId);
    // Still inside the cached window: trusted without asking.
    expect((await readSession(sessionId)).status).toBe(200);

    api.clock.advance(SESSION_CACHE_SECONDS * MS_PER_SECOND);
    const refused = await readSession(sessionId);
    expect(refused.status).toBe(401);
    expect((await errorOf(refused)).code).toBe("auth.signed_out");
    expect(cookieValue(refused)).toBe("");
    expect(refused.headers.get("set-cookie")).toContain("Max-Age=0");
    // Forgotten here as well: the next request asks BuildBase again, and is refused again.
    const checks = profileChecks();
    expect((await readSession(sessionId)).status).toBe(401);
    expect(profileChecks()).toBe(checks + 1);
  });

  it("AC-F011-2 answers 401 without a cookie or with a session BuildBase does not know", async () => {
    expect((await readSession(null)).status).toBe(401);
    const unknown = await readSession("not-a-session");
    expect(unknown.status).toBe(401);
    expect((await errorOf(unknown)).code).toBe("auth.signed_out");
  });

  it("AC-F011-2 a session whose cache entry is gone is checked again, and its sign-in time is unknown", async () => {
    const { sessionId } = await api.signIn(api.fake.addUser({ email: "evicted@example.com" }));
    await clearSessionCache();
    const response = await readSession(sessionId);
    expect(response.status).toBe(200);
    expect((await response.json<SessionAnswer>()).session.signedInAt).toBeNull();
  });
});

describe("POST /v1/auth/signout", () => {
  const signOut = (sessionId: string | null) =>
    api.call("/v1/auth/signout", sessionId, { method: "POST" });

  it("AC-F011-2 ends the session at BuildBase, forgets it and clears the cookie", async () => {
    const { sessionId } = await api.signIn(api.fake.addUser({ email: "leaving@example.com" }));
    const response = await signOut(sessionId);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ signedOut: true });
    expect(cookieValue(response)).toBe("");
    expect(api.fake.state.sessions.get(sessionId)?.revoked).toBe(true);
    expect(api.fake.requestsTo("/logout").map((r) => r.sessionId)).toContain(sessionId);
    expect((await readSession(sessionId)).status).toBe(401);
  });

  it("signing out without a session is not an error", async () => {
    const before = api.fake.requestsTo("/logout").length;
    const response = await signOut(null);
    expect(response.status).toBe(200);
    expect(api.fake.requestsTo("/logout")).toHaveLength(before);
  });
});
