/**
 * MCP rate limiting (AC-F049-4): Cloudflare's rate limiting binding
 * `MCP_RATE_LIMITER` (wrangler.jsonc: MCP_RATE_LIMIT_REQUESTS per
 * MCP_RATE_LIMIT_PERIOD_SECONDS), keyed by the person the agent acts for,
 * so every agent and connection of one person shares one budget. It runs
 * after the token is verified and before anything else; over the limit the
 * answer is 429 with `Retry-After`. Without the binding every request is
 * refused (closed, never open).
 */
import { MCP_RATE_LIMIT_PERIOD_SECONDS } from "@ce/core/constants";
import type { AgentAuth } from "../platform/buildbase/index.ts";

export const RATE_LIMIT_BINDING = "MCP_RATE_LIMITER";

/** Who is counted: BuildBase's user id, or the session for a token without one. */
export function rateLimitKey(auth: AgentAuth | null): string | null {
  if (auth === null) return null;
  if (auth.userId !== undefined && auth.userId !== "") return `user:${auth.userId}`;
  return auth.sessionId === "" ? null : `session:${auth.sessionId}`;
}

function isRateLimit(value: unknown): value is RateLimit {
  return (
    typeof value === "object" &&
    value !== null &&
    "limit" in value &&
    typeof value.limit === "function"
  );
}

/** The Worker's rate limiting binding, or null without one. */
export function rateLimiterOf(env: object): RateLimit | null {
  const value: unknown = (env as Record<string, unknown>)[RATE_LIMIT_BINDING];
  return isRateLimit(value) ? value : null;
}

/** The SDK's `rateLimit` gate over `limiter`. */
export function limitPerPerson(limiter: RateLimit | null) {
  const refused = { ok: false, retryAfter: MCP_RATE_LIMIT_PERIOD_SECONDS };
  return async (auth: AgentAuth | null): Promise<{ ok: boolean; retryAfter?: number }> => {
    const key = rateLimitKey(auth);
    if (limiter === null || key === null) return refused;
    const { success } = await limiter.limit({ key });
    return success ? { ok: true } : refused;
  };
}
