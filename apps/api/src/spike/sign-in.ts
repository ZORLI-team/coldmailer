import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import { z } from "zod";
import type { SpikeEnv } from "./env.ts";
import { readSpikeEnv } from "./env.ts";

/** The cookie the spike sets; T-014 owns the real one. */
export const SPIKE_SESSION_COOKIE = "ce_spike_session";

const verifyBody = z.object({ code: z.string().min(1) });

// BuildBase answers `{ success, data }` envelopes; some reads answer the bare object.
const tokenAnswer = z.object({ data: z.object({ sessionId: z.string().min(1) }) });
const profileFields = z.object({
  _id: z.string().optional(),
  id: z.string().optional(),
  email: z.string(),
  name: z.string().optional(),
});
const profileAnswer = z.union([z.object({ data: profileFields }), profileFields]);

export interface SpikeProfile {
  id: string;
  email: string;
  name?: string;
}

/**
 * Swaps a one-time hosted sign-in code for a BuildBase session id. SDK 1.2 has
 * no helper for this server-side step, so this is the pinned hono example's
 * `exchangeCode` (docs/SOURCES.md), with the answer checked by zod.
 */
export async function exchangeCode(env: SpikeEnv, code: string): Promise<string | null> {
  const response = await fetch(`${env.BUILDBASE_SERVER_URL}/api/v1/auth/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code,
      orgId: env.BUILDBASE_ORG_ID,
      clientId: env.BUILDBASE_CLIENT_ID,
      clientSecret: env.BUILDBASE_CLIENT_SECRET,
    }),
  });
  if (!response.ok) return null;
  const parsed = tokenAnswer.safeParse(await response.json());
  return parsed.success ? parsed.data.data.sessionId : null;
}

/**
 * Reads the signed-in person, as the SDK's `users.getProfile()` does: the same
 * route and `x-session-id` header. The SDK's own client (`BuildBase()`) is in
 * the root `@buildbase/sdk` entry, which the lint rules keep out of apps/api
 * (CR-011); `mcp.test.ts` runs that client in workerd through the agent stack.
 */
export async function readProfile(
  env: SpikeEnv,
  sessionId: string,
): Promise<SpikeProfile | "signed-out" | null> {
  const response = await fetch(`${env.BUILDBASE_SERVER_URL}/api/v1/public/profile`, {
    headers: { "x-session-id": sessionId },
  });
  if (response.status === 401) return "signed-out";
  if (!response.ok) return null;
  const parsed = profileAnswer.safeParse(await response.json());
  if (!parsed.success) return null;
  const fields = "data" in parsed.data ? parsed.data.data : parsed.data;
  const id = fields._id ?? fields.id;
  if (id === undefined) return null;
  return { id, email: fields.email, ...(fields.name === undefined ? {} : { name: fields.name }) };
}

/** `POST /auth/verify`: the code from the hosted sign-in page in, a session cookie out. */
export function signInRoutes(): Hono {
  const app = new Hono();
  app.post("/auth/verify", async (c) => {
    const config = readSpikeEnv(c.env);
    if (!config.ok)
      return c.json({ error: { code: "not_configured", missing: config.missing } }, 503);
    const body = verifyBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: { code: "invalid_body" } }, 400);

    const sessionId = await exchangeCode(config.env, body.data.code);
    if (sessionId === null) return c.json({ error: { code: "sign_in_failed" } }, 401);
    const profile = await readProfile(config.env, sessionId);
    if (profile === "signed-out" || profile === null) {
      return c.json({ error: { code: "sign_in_failed" } }, 401);
    }
    setCookie(c, SPIKE_SESSION_COOKIE, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      path: "/",
    });
    return c.json({ user: profile });
  });
  return app;
}
