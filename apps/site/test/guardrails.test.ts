import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guardrails } from "../src/lib/guardrails.ts";
import { parsePolicy, policyNumber } from "../src/lib/policy.ts";

const constants = readFileSync(new URL("../../../docs/plan/CONSTANTS.md", import.meta.url), "utf8");

describe("landing page guardrails", () => {
  it("states the policy numbers from CONSTANTS.md, never its own", () => {
    const policy = parsePolicy(constants);
    const rows = guardrails(policy);
    const sends = rows.find((row) => row.what === "Sends per mailbox")?.rule ?? "";
    expect(sends).toContain(`${policyNumber(policy, "DAILY_CAP_WARMED")} a day`);
    const spacing = rows.find((row) => row.what === "Spacing")?.rule ?? "";
    expect(spacing).toContain(
      `${policyNumber(policy, "SEND_SPACING_MIN_SECONDS") / 60} to ${policyNumber(policy, "SEND_SPACING_MAX_SECONDS") / 60} minutes`,
    );
    const bounces = rows.find((row) => row.what === "Bounces")?.rule ?? "";
    expect(bounces).toContain(`${policyNumber(policy, "BOUNCE_PAUSE_RATE") * 100}%`);
  });

  it("fails the build when a constant it needs is missing", () => {
    expect(() => guardrails(parsePolicy("| `DAILY_CAP_WARMED` | `30` |\n"))).toThrow(
      /CONSTANTS.md has no number named/,
    );
  });
});
