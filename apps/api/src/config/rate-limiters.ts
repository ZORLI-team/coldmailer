/**
 * The Worker's rate limiting bindings (wrangler.jsonc `ratelimits`), by name:
 * MCP requests per person (T-063), the REST API per caller, the public routes
 * per IP address (CR-144), and one agent's calls about its tasks (CR-185).
 * Their limits are the MCP_RATE_LIMIT_*, API_RATE_LIMIT_*,
 * PUBLIC_RATE_LIMIT_* and TASK_AGENT_RATE_LIMIT_* constants, which
 * `rate-limiters.test.ts` holds wrangler.jsonc to.
 */
import type { WorkerBindings } from "./env.ts";

export const RATE_LIMITERS = Object.freeze({
  mcp: "MCP_RATE_LIMITER",
  api: "API_RATE_LIMITER",
  public: "PUBLIC_RATE_LIMITER",
  taskAgent: "TASK_AGENT_RATE_LIMITER",
} as const satisfies Record<string, keyof WorkerBindings>);
export type RateLimiterName = keyof typeof RATE_LIMITERS;

function isRateLimit(value: unknown): value is RateLimit {
  return (
    typeof value === "object" &&
    value !== null &&
    "limit" in value &&
    typeof value.limit === "function"
  );
}

/** The Worker's rate limiter, or null without its binding. */
export function rateLimiterOf(env: object, name: RateLimiterName): RateLimit | null {
  const value: unknown = (env as Partial<Record<string, unknown>>)[RATE_LIMITERS[name]];
  return isRateLimit(value) ? value : null;
}
