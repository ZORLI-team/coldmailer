import { Hono } from "hono";
import { z } from "zod";
import { MS_PER_SECOND } from "../clock/index.ts";
import type { FakeCore, FakeEnv } from "./core.ts";
import { bearer, ok, readBody, refuse } from "./core.ts";
import type { FakeUser } from "./state.ts";

const authRequestBody = z.object({
  orgId: z.string(),
  clientId: z.string(),
  redirect: z.object({ success: z.url(), error: z.url() }),
  state: z.string().optional(),
});

const tokenBody = z.object({
  code: z.string().min(1),
  orgId: z.string(),
  clientId: z.string(),
  clientSecret: z.string(),
});

/**
 * Sign-in: the hosted page request, the hosted page itself (which signs in a
 * seeded person at once, with no outside account), the code-for-session
 * exchange, and the service-session exchange with the org API token.
 */
export function authRoutes(core: FakeCore): Hono<FakeEnv> {
  const app = new Hono<FakeEnv>();

  app.post("/api/v1/auth/request", async (c) => {
    const body = await readBody(c, authRequestBody);
    if (!body) return refuse(c, 400, "Invalid sign-in request");
    if (body.orgId !== core.config.orgId || body.clientId !== core.config.clientId) {
      return refuse(c, 400, "Unknown organization or client");
    }
    const id = core.newToken("request");
    core.state.signInRequests.set(id, {
      id,
      successUrl: body.redirect.success,
      errorUrl: body.redirect.error,
      ...(body.state === undefined ? {} : { state: body.state }),
    });
    const redirectUrl = `${core.baseUrl}/sign-in?request=${encodeURIComponent(id)}`;
    return ok(c, { redirectUrl });
  });

  // The hosted sign-in page. The user query parameter picks a seeded person
  // by id or email; without it the first person is signed in.
  app.get("/sign-in", (c) => {
    const request = core.state.signInRequests.get(c.req.query("request") ?? "");
    if (!request) return refuse(c, 404, "Unknown sign-in request");
    core.state.signInRequests.delete(request.id);
    const user = pickUser(core, c.req.query("user"));
    const target = new URL(user ? request.successUrl : request.errorUrl);
    if (user) target.searchParams.set("code", issueSignInCode(core, user._id));
    else target.searchParams.set("error", "no_user");
    if (request.state !== undefined) target.searchParams.set("state", request.state);
    return c.redirect(target.toString(), 302);
  });

  app.post("/api/v1/auth/token", async (c) => {
    const body = await readBody(c, tokenBody);
    if (!body) return refuse(c, 400, "Missing code");
    if (body.orgId !== core.config.orgId || body.clientId !== core.config.clientId) {
      return refuse(c, 400, "Unknown organization or client");
    }
    if (body.clientSecret !== core.config.clientSecret) {
      return refuse(c, 401, "Invalid client secret");
    }
    const code = core.state.codes.get(body.code);
    if (!code || code.used) return refuse(c, 400, "Invalid or expired authorization code");
    code.used = true;
    const sessionId = startUserSession(core, code.userId);
    return ok(c, { sessionId });
  });

  // Assumed shape of the plan's "org-token exchange" (AC-F011-3): the org API
  // token buys a short-lived service session. T-004 confirms it against the
  // SDK (see packages/testing/README.md).
  app.post("/api/v1/auth/service-session", (c) => {
    if (bearer(c) !== core.config.apiToken) return refuse(c, 401, "Invalid API token");
    const sessionId = core.newToken("session");
    const now = core.clock.now();
    const expiresAt = now + core.config.serviceSessionSeconds * MS_PER_SECOND;
    core.state.sessions.set(sessionId, {
      sessionId,
      kind: "service",
      createdAt: now,
      expiresAt,
      revoked: false,
    });
    return ok(c, { sessionId, expiresAt: new Date(expiresAt).toISOString() });
  });

  return app;
}

/** Profile and sign-out, under `/api/v1/public` (the session is already checked). */
export function profileRoutes(core: FakeCore): Hono<FakeEnv> {
  const app = new Hono<FakeEnv>();

  app.get("/profile", (c) => {
    const session = c.get("session");
    if (session.kind === "service") {
      return c.json({ _id: core.config.orgId, name: "Service", email: "", role: "service" });
    }
    const user = core.state.users.get(session.userId ?? "");
    if (!user) return refuse(c, 404, "User not found");
    return c.json(user);
  });

  // What the React SDK reads as a session loads (CR-032, T-077): no push
  // device, and no custom attributes or feature flags for anyone.
  app.get("/device-token", (c) => ok(c, { deviceToken: "" }));
  app.get("/users/attributes", (c) => ok(c, {}));
  app.get("/users/features", (c) => ok(c, {}));

  app.all("/logout", (c) => {
    c.get("session").revoked = true;
    return ok(c, { message: "Signed out" });
  });

  return app;
}

/** A one-time sign-in code for a person, as the hosted page would hand back. */
export function issueSignInCode(core: FakeCore, userId: string): string {
  const code = core.newToken("code");
  core.state.codes.set(code, { code, userId, used: false });
  return code;
}

export function startUserSession(core: FakeCore, userId: string): string {
  const sessionId = core.newToken("session");
  core.state.sessions.set(sessionId, {
    sessionId,
    kind: "user",
    userId,
    createdAt: core.clock.now(),
    revoked: false,
  });
  return sessionId;
}

function pickUser(core: FakeCore, wanted: string | undefined): FakeUser | undefined {
  const users = [...core.state.users.values()];
  if (wanted === undefined || wanted === "") return users[0];
  return users.find((user) => user._id === wanted || user.email === wanted);
}
