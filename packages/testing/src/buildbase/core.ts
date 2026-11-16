import type { Context } from "hono";
import type { z } from "zod";
import type { Clock } from "../clock/index.ts";
import type { FakeBuildBaseState, FakeSession } from "./state.ts";
import { idSequence } from "./state.ts";

/** The credentials the fake accepts. All fake values; see fixtures/buildbase.ts. */
export interface FakeBuildBaseConfig {
  orgId: string;
  clientId: string;
  clientSecret: string;
  /** The org API token, `<orgId>:<secret>`. */
  apiToken: string;
  webhookSecret: string;
  /** Unused since the service-session exchange was found not to exist (CR-009); kept for callers. */
  serviceSessionSeconds: number;
  /**
   * Whether `/api/v1/public` routes take the org API token as the Bearer, as a
   * service caller reaching every workspace. Assumed (CR-009): the real server
   * refuses it on `GET /api/v1/public/workspaces`; false makes the fake do so too.
   */
  orgTokenOnPublicRoutes: boolean;
  holdDefaultSeconds: number;
  startingCredits: number;
}

/** What every route module shares. */
export interface FakeCore {
  state: FakeBuildBaseState;
  clock: Clock;
  config: FakeBuildBaseConfig;
  /** Where the fake is reachable; changes when it is served on a port. */
  baseUrl: string;
  newId: () => string;
  newToken: (kind: "code" | "session" | "request" | "hold" | "event") => string;
}

/** Hono bindings: the session a `/api/v1/public` route runs under. */
export interface FakeEnv {
  Variables: { session: FakeSession };
}

export function createCore(
  state: FakeBuildBaseState,
  clock: Clock,
  config: FakeBuildBaseConfig,
  baseUrl: string,
): FakeCore {
  const tokens = {
    code: idSequence("c"),
    session: idSequence("s"),
    request: idSequence("r"),
    hold: idSequence("h"),
    event: idSequence("evt_"),
  };
  return {
    state,
    clock,
    config,
    baseUrl,
    newId: idSequence(),
    newToken: (kind) => tokens[kind](),
  };
}

/** A refusal shaped like BuildBase's: `{ success: false, message, code? }`. */
export function refuse(
  c: Context,
  status: 400 | 401 | 402 | 403 | 404 | 409,
  message: string,
  extra: Record<string, unknown> = {},
): Response {
  return c.json({ success: false, message, ...extra }, status);
}

/** A success wrapped the way the SDK's unwrapping expects: `{ success: true, data }`. */
export function ok(c: Context, data: unknown): Response {
  return c.json({ success: true, data });
}

/** Reads a JSON body and parses it with `schema`; null when it is not JSON or does not match. */
export async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  const raw: unknown = await c.req.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearer(c: Context): string | null {
  const header = c.req.header("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

/** The live session for an id, or null when unknown, revoked or expired. */
export function liveSession(core: FakeCore, sessionId: string | undefined): FakeSession | null {
  if (sessionId === undefined) return null;
  const session = core.state.sessions.get(sessionId);
  if (!session || session.revoked) return null;
  if (session.expiresAt !== undefined && session.expiresAt <= core.clock.now()) return null;
  return session;
}
