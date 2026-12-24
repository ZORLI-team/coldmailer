// CR-156: wrangler.jsonc binds each rate limiter the code reads, in every
// environment, at the limits of docs/plan/CONSTANTS.md, and no other one.
import {
  API_RATE_LIMIT_PERIOD_SECONDS,
  API_RATE_LIMIT_REQUESTS,
  MCP_RATE_LIMIT_PERIOD_SECONDS,
  MCP_RATE_LIMIT_REQUESTS,
  PUBLIC_RATE_LIMIT_PERIOD_SECONDS,
  PUBLIC_RATE_LIMIT_REQUESTS,
  TASK_AGENT_RATE_LIMIT_PERIOD_SECONDS,
  TASK_AGENT_RATE_LIMIT_REQUESTS,
} from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { RATE_LIMITERS, rateLimiterOf } from "./index.ts";

const [text = ""] = Object.values(
  import.meta.glob<string>("../../wrangler.jsonc", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);

interface WorkerConfig {
  ratelimits?: { name: string; simple: { limit: number; period: number } }[];
}

/** wrangler.jsonc without its whole-line comments. */
const config = JSON.parse(
  text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n"),
) as WorkerConfig & { env: { dev: WorkerConfig; staging: WorkerConfig } };

const EXPECTED = {
  [RATE_LIMITERS.mcp]: { limit: MCP_RATE_LIMIT_REQUESTS, period: MCP_RATE_LIMIT_PERIOD_SECONDS },
  [RATE_LIMITERS.api]: { limit: API_RATE_LIMIT_REQUESTS, period: API_RATE_LIMIT_PERIOD_SECONDS },
  [RATE_LIMITERS.public]: {
    limit: PUBLIC_RATE_LIMIT_REQUESTS,
    period: PUBLIC_RATE_LIMIT_PERIOD_SECONDS,
  },
  [RATE_LIMITERS.taskAgent]: {
    limit: TASK_AGENT_RATE_LIMIT_REQUESTS,
    period: TASK_AGENT_RATE_LIMIT_PERIOD_SECONDS,
  },
};

describe("the Worker's rate limiters", () => {
  it.each([
    ["the top level", config],
    ["env.staging", config.env.staging],
    ["env.dev", config.env.dev],
  ] as const)("CR-156 %s binds each one at its constants", (_label, worker) => {
    const bound = (worker.ratelimits ?? []).map(({ name, simple }) => [name, simple]);
    expect(Object.fromEntries(bound)).toEqual(EXPECTED);
  });

  it("CR-156 reads a limiter by name, and answers null without its binding", () => {
    const limiter = { limit: () => Promise.resolve({ success: true }) };
    expect(rateLimiterOf({ API_RATE_LIMITER: limiter }, "api")).toBe(limiter);
    expect(rateLimiterOf({ API_RATE_LIMITER: limiter }, "public")).toBeNull();
    expect(rateLimiterOf({ API_RATE_LIMITER: "not a binding" }, "api")).toBeNull();
  });
});
