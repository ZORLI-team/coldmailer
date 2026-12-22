/**
 * `GET /v1/mcp/me` (CR-111): BuildBase's "Application profile URL" for the
 * agent client. An agent (or BuildBase) sends the access token `/v1/mcp/token`
 * minted; the token is verified exactly as the MCP endpoint verifies it (the
 * agent token secret, the expiry, the endpoint as its audience), the
 * person's BuildBase session inside it is decrypted and their profile read
 * from BuildBase with it. The answer names the person and the grant, never
 * the session or the token. Without a good token: 401 with the RFC 9728
 * challenge, as `/mcp` answers. Rate limited per person like `/mcp`.
 * Public in the route registry: the token is its own authentication.
 *
 * `POST /v1/mcp/revoke` (CR-111): BuildBase's "Application revoke URL". It
 * signs the call (`{ userId, clientId, reason }`) with the agent client's
 * secret, as it signs token requests. The API keeps no agent tokens or
 * sessions of its own to forget (each token carries its session, which
 * BuildBase ends), so a revocation is logged and audited.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { rateLimiterOf, workerSecretsOf } from "../config/index.ts";
import { facadeFor } from "../http/routes/auth/current.ts";
import { defineRoute, PUBLIC, type ApiRoute } from "../http/registry.ts";
import type { AppEnv } from "../http/types.ts";
import { auditLog } from "@ce/db";
import { createEventRuntime } from "../events/runtime.ts";
import { revokeAgentAccess, verifyAgentAccess } from "../platform/buildbase/index.ts";
import { agentRequestSecret } from "./agent-client.ts";
import { agentEndpoints } from "./connection.ts";
import { limitPerPerson } from "./rate-limit.ts";
import { agentTokenSecret } from "./secret.ts";
import { apiOrigin } from "./stack.ts";

const OK = 200;
const UNAUTHORIZED = 401;
const TOO_MANY = 429;

const NO_STORE = { "Cache-Control": "no-store" } as const;

function refused(metadata: string): Response {
  return new Response(
    JSON.stringify({
      error: "invalid_token",
      error_description: "A valid access token is required.",
    }),
    {
      status: UNAUTHORIZED,
      headers: {
        ...NO_STORE,
        "Content-Type": "application/json",
        "WWW-Authenticate": `Bearer resource_metadata="${metadata}", error="invalid_token"`,
      },
    },
  );
}

const isSignedOut = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.signedOut.code;

async function profile(c: Context<AppEnv>): Promise<Response> {
  const where = agentEndpoints(apiOrigin(c));
  const secret = await agentTokenSecret(workerSecretsOf(c.env).MASTER_KEY);
  const auth = await verifyAgentAccess({
    authorization: c.req.header("Authorization"),
    secret,
    resource: [where.endpoint],
  });
  if (auth === null || auth.sessionId === "") return refused(where.metadata);
  const limit = await limitPerPerson(rateLimiterOf(c.env, "mcp"))(auth);
  if (!limit.ok)
    return new Response(JSON.stringify({ error: "rate_limited" }), {
      status: TOO_MANY,
      headers: {
        ...NO_STORE,
        "Content-Type": "application/json",
        "Retry-After": String(limit.retryAfter ?? 0),
      },
    });
  let user;
  try {
    user = (await (await facadeFor(c).sessions()).validate(auth.sessionId)).user;
  } catch (error) {
    // BuildBase ended the session inside the token: the token no longer acts for anyone.
    if (isSignedOut(error)) return refused(where.metadata);
    throw error;
  }
  const body = {
    sub: user.id,
    userId: user.id,
    email: user.email,
    name: user.name ?? null,
    workspaceId: auth.workspaceId ?? null,
    scopes: auth.scopes ?? [],
    expiresAt: auth.expiresAt,
  };
  return new Response(JSON.stringify(body), {
    status: OK,
    headers: { ...NO_STORE, "Content-Type": "application/json" },
  });
}

async function revoke(c: Context<AppEnv>): Promise<Response> {
  const logger = c.get("logger");
  const { status, body } = await revokeAgentAccess({
    authorization: c.req.header("Authorization"),
    clientSecret: await agentRequestSecret(c),
    onRevoke: async ({ userId, clientId, reason }) => {
      await createEventRuntime(c.env)
        .db.forInstance()
        .insert(auditLog, {
          actor: "system",
          action: "agent_grant.revoked",
          subject: `user:${userId}`,
          before: null,
          after: { clientId, reason },
          correlationId: logger.correlationId,
        });
      logger.info("agent grant revoked", { reason });
    },
  });
  if (status !== OK) logger.warn("agent revoke request refused", { status });
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...NO_STORE, "Content-Type": "application/json" },
  });
}

export const agentProfileRoutes: ApiRoute[] = [
  defineRoute({
    permission: PUBLIC,
    route: createRoute({
      method: "get",
      path: "/me",
      operationId: "agentProfile",
      hide: true,
      tags: ["mcp"],
      summary: "The agent's person, from its access token (BuildBase's applicationProfileUrl)",
      responses: { 200: { description: "The person and the grant, or the 401 challenge." } },
    }),
    handler: profile,
  }),
  defineRoute({
    permission: PUBLIC,
    route: createRoute({
      method: "post",
      path: "/revoke",
      operationId: "revokeAgentGrant",
      hide: true,
      tags: ["mcp"],
      summary: "BuildBase ended an agent's grant (its applicationRevokeUrl)",
      responses: { 200: { description: "Recorded, or 401 when BuildBase did not sign it." } },
    }),
    handler: revoke,
  }),
];
