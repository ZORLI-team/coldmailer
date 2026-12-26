import { Hono } from "hono";
import { z } from "zod";
import { MS_PER_SECOND } from "@ce/core/time";
import type { FakeCore, FakeEnv } from "./core.ts";
import { ok, readBody, refuse } from "./core.ts";
import type { FakeUser } from "./state.ts";

/** The person the fake's service sessions act as (the real one is the token owner). */
const SERVICE_USER_ID = "000000000000000000000000";
const exchangeBody = z.object({
  token: z.string(),
  expiresIn: z.number().int().positive().optional(),
});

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
 * exchange, and the refusal the real server gives the assumed service-session
 * exchange (CR-009).
 */
export function authRoutes(core: FakeCore): Hono<FakeEnv> {
  const app = new Hono<FakeEnv>();

  app.post("/api/v1/auth/request", async (c) => {
    const body = await readBody(c, authRequestBody);
    if (!body) return refuse(c, 400, "Invalid sign-in request");
    // As the real server answers (checked 2026-11-16): 404 for an unknown
    // organization, but 200 with `success: false` for a wrong client id.
    if (body.orgId !== core.config.orgId) {
      return refuse(c, 404, `Organization not found with id ${body.orgId}`);
    }
    if (body.clientId !== core.config.clientId) {
      return c.json({ success: false, message: "Invalid client id" }, 200);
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
    // As the real server answers (checked 2026-11-21, CR-117): the client, then its
    // secret, then the code, each refused with 400, whatever the code is.
    if (body.orgId !== core.config.orgId) {
      return refuse(c, 404, `Organization not found with id ${body.orgId}`);
    }
    if (body.clientId !== core.config.clientId) return refuse(c, 400, "Invalid client id");
    if (body.clientSecret !== core.config.clientSecret) {
      return refuse(c, 400, "Invalid client secret");
    }
    const code = core.state.codes.get(body.code);
    if (!code || code.used) return refuse(c, 400, "Invalid or expired authorization code");
    code.used = true;
    const sessionId = startUserSession(core, code.userId);
    return ok(c, { sessionId });
  });

  // The plan's "org-token exchange" does not exist on the real server: it
  // answers 401 even for a valid org API token (checked 2026-11-16, CR-009).
  // Background work swaps the token at `/api/v1/public/token/exchange` instead.
  app.post("/api/v1/auth/service-session", (c) => refuse(c, 401, "Unauthorized"));

  // The documented server-side path (the HTTP API reference and the SDK README,
  // "Server-Side (REST API)"): the org API token swapped for a session id, sent
  // afterwards as `x-session-id`. Answers as the real server does (checked
  // 2026-11-21): the bare `{ sessionId, expiresIn, userId, orgId }`. The real
  // session is the token owner's; the fake's reaches every workspace.
  app.post("/api/v1/public/token/exchange", async (c) => {
    const body = await readBody(c, exchangeBody);
    if (!body || body.token !== core.config.apiToken)
      return c.json(
        { success: false, code: "invalid_token", message: "Invalid or inactive API token." },
        401,
      );
    const expiresIn = body.expiresIn ?? core.config.serviceSessionSeconds;
    const sessionId = startServiceSession(core, expiresIn);
    return c.json({ sessionId, expiresIn, userId: SERVICE_USER_ID, orgId: core.config.orgId });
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

/** A service session, as the token exchange gives for the org API token. */
export function startServiceSession(
  core: FakeCore,
  expiresIn = core.config.serviceSessionSeconds,
): string {
  const sessionId = core.newToken("session");
  const now = core.clock.now();
  core.state.sessions.set(sessionId, {
    sessionId,
    kind: "service",
    createdAt: now,
    expiresAt: now + expiresIn * MS_PER_SECOND,
    revoked: false,
  });
  return sessionId;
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
