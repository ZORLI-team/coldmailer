// T-063: apps/api/wrangler.jsonc binds Cloudflare's rate limiting binding for
// the MCP endpoint in every environment, at MCP_RATE_LIMIT_REQUESTS per
// MCP_RATE_LIMIT_PERIOD_SECONDS (AC-F049-4), and the agent token secret is
// derived from MASTER_KEY, never MASTER_KEY itself (AC-F049-1).
import { MCP_RATE_LIMIT_PERIOD_SECONDS, MCP_RATE_LIMIT_REQUESTS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { RATE_LIMITERS } from "../config/index.ts";
import { randomMasterKey } from "../platform/vault/fixtures/vault.ts";
import { rateLimitKey } from "./rate-limit.ts";
import { agentTokenSecret } from "./secret.ts";

const [text = ""] = Object.values(
  import.meta.glob<string>("../../wrangler.jsonc", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);

interface RateLimitConfig {
  name: string;
  namespace_id: string;
  simple: { limit: number; period: number };
}
interface WorkerConfig {
  ratelimits?: RateLimitConfig[];
}

/** wrangler.jsonc without its whole-line comments. */
const config = JSON.parse(
  text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n"),
) as WorkerConfig & { env: { dev: WorkerConfig; staging: WorkerConfig } };

describe.each([
  ["the top level", config],
  ["env.staging", config.env.staging],
  ["env.dev", config.env.dev],
] as const)("wrangler.jsonc, %s", (_label, worker) => {
  it("AC-F049-4 binds the MCP rate limiter at MCP_RATE_LIMIT_REQUESTS per MCP_RATE_LIMIT_PERIOD_SECONDS", () => {
    const binding = worker.ratelimits?.find((entry) => entry.name === RATE_LIMITERS.mcp);
    expect(binding?.simple).toEqual({
      limit: MCP_RATE_LIMIT_REQUESTS,
      period: MCP_RATE_LIMIT_PERIOD_SECONDS,
    });
    expect(binding?.namespace_id).toBe(config.ratelimits?.[0]?.namespace_id);
  });
});

describe("the rate limit's key", () => {
  it("AC-F049-4 counts the person, else the session, and never an unknown caller", () => {
    expect(rateLimitKey({ sessionId: "s1", userId: "u1" })).toBe("user:u1");
    expect(rateLimitKey({ sessionId: "s1" })).toBe("session:s1");
    expect(rateLimitKey({ sessionId: "" })).toBeNull();
    expect(rateLimitKey(null)).toBeNull();
  });
});

describe("the agent token secret", () => {
  it("AC-F049-1 is derived from MASTER_KEY: stable, its own, and refused without a key", async () => {
    const masterKey = randomMasterKey();
    const secret = await agentTokenSecret(masterKey);
    expect(secret).not.toBe(masterKey);
    expect(await agentTokenSecret(masterKey)).toBe(secret);
    expect(await agentTokenSecret(randomMasterKey())).not.toBe(secret);
    await expect(agentTokenSecret(undefined)).rejects.toMatchObject({
      code: "vault.master_key_missing",
    });
    await expect(agentTokenSecret("short")).rejects.toMatchObject({
      code: "vault.master_key_invalid",
    });
  });
});
