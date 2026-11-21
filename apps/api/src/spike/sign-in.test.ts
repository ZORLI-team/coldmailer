import { afterEach, describe, expect, it, vi } from "vitest";
import { spikeApp } from "./index.ts";
import { API_ORIGIN, setupFakeBuildBase } from "./fixtures/fake-buildbase.ts";
import { readProfile, SPIKE_SESSION_COOKIE } from "./sign-in.ts";

// T-008 unmounted the spike from the Worker; its tests drive the spike app directly.
const app = spikeApp();

afterEach(() => {
  vi.unstubAllGlobals();
});

function verify(env: unknown, body: unknown) {
  return app.request(
    `${API_ORIGIN}/spike/auth/verify`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    env,
  );
}

describe("T-004 spike: BuildBase sign-in on the API Worker", () => {
  it("runs inside workerd, not Node", () => {
    expect(navigator.userAgent).toBe("Cloudflare-Workers");
  });

  it("AC-F011-1 (spike) swaps the hosted sign-in code for a session and sets an HttpOnly, Secure, SameSite=Lax cookie", async () => {
    const { fake, owner, env, outbound } = setupFakeBuildBase();
    const code = fake.issueSignInCode(owner._id);

    const response = await verify(env, { code });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      user: { id: owner._id, email: "owner@example.com", name: "Olive Owner" },
    });
    const cookie = response.headers.get("set-cookie") ?? "";
    const sessionId = [...fake.state.sessions.values()].find(
      (s) => s.userId === owner._id,
    )?.sessionId;
    expect(sessionId).toBeDefined();
    expect(cookie).toContain(`${SPIKE_SESSION_COOKIE}=${sessionId ?? ""}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    // The profile was read with the new session, and nothing else was called.
    expect(fake.requestsTo("/profile").map((r) => r.sessionId)).toEqual([sessionId]);
    expect(new Set(outbound)).toEqual(new Set([new URL(fake.baseUrl).origin]));
  });

  it("AC-F011-1 (spike) refuses a code that was already used, unknown, or swapped with the wrong client secret", async () => {
    const { fake, owner, env } = setupFakeBuildBase();
    const code = fake.issueSignInCode(owner._id);

    expect((await verify({ ...env, BUILDBASE_CLIENT_SECRET: "wrong" }, { code })).status).toBe(401);
    expect((await verify(env, { code })).status).toBe(200);
    expect((await verify(env, { code })).status).toBe(401);
    expect((await verify(env, { code: "unknown" })).status).toBe(401);
  });

  it("answers 400 for a body without a code", async () => {
    const { env } = setupFakeBuildBase();
    const response = await verify(env, { nope: true });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "invalid_body" } });
  });

  it("answers 503 naming the missing variables, never their values", async () => {
    const { env } = setupFakeBuildBase();
    const response = await verify(
      { BUILDBASE_SERVER_URL: env.BUILDBASE_SERVER_URL, BUILDBASE_CLIENT_SECRET: "x" },
      { code: "c" },
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: {
        code: "not_configured",
        missing: [
          "BUILDBASE_ORG_ID",
          "BUILDBASE_CLIENT_ID",
          "BUILDBASE_API_TOKEN",
          "AGENT_TOKEN_SECRET",
        ],
      },
    });
  });

  it("AC-F011-2 (spike) a 401 from BuildBase for a revoked session reads as signed out", async () => {
    const { fake, owner, env } = setupFakeBuildBase();
    const sessionId = fake.signIn(owner._id);

    expect(await readProfile(env, sessionId)).toMatchObject({ id: owner._id });
    fake.revokeSession(sessionId);
    expect(await readProfile(env, sessionId)).toBe("signed-out");
  });
});
