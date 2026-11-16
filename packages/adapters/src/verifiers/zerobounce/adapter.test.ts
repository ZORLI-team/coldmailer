// T-050: what the ZeroBounce adapter asks ZeroBounce, how its statuses read,
// and the registry entry that keeps it off until a workspace adds its own
// key (AC-F039-2).
import { createFakeZeroBounce, FAKE_ZEROBOUNCE_KEY } from "@ce/testing/fakes/zerobounce";
import { describe, expect, it } from "vitest";
import { adapterRegistry } from "../../registry.ts";
import { verdictOf } from "./adapter.ts";
import { ZEROBOUNCE_API_KEY_SECRET, ZEROBOUNCE_VALIDATE_URL } from "./manifest.ts";

describe("ZeroBounce verifier adapter", () => {
  it("AC-F039-2 is a verifier adapter in the registry that reads its key from the workspace vault and never sends mail", () => {
    expect(adapterRegistry.list("verifier").map((entry) => entry.id)).toEqual(["zerobounce"]);
    expect(adapterRegistry.find("zerobounce")).toMatchObject({
      kind: "verifier",
      secrets: [ZEROBOUNCE_API_KEY_SECRET],
      allowedFor: ["verifying"],
    });
  });

  it("AC-F039-2 asks the validate API about the address and keeps ZeroBounce's own words", async () => {
    const fake = createFakeZeroBounce();
    fake.statuses.set("tom@harborandpine.example", "invalid");
    const adapter = adapterRegistry.create("verifier", "zerobounce", {
      config: {},
      apiKey: FAKE_ZEROBOUNCE_KEY,
      fetch: fake.fetch,
    });
    expect(await adapter.verify("tom@harborandpine.example")).toEqual({
      verdict: "invalid",
      detail: "invalid: mailbox_not_found",
    });
    expect(await adapter.verify("rhea@bluekettle.example")).toEqual({
      verdict: "risky",
      detail: "unknown",
    });
    expect(fake.checked).toEqual(["tom@harborandpine.example", "rhea@bluekettle.example"]);
    expect(fake.requested[0]?.startsWith(ZEROBOUNCE_VALIDATE_URL)).toBe(true);
  });

  it("reads each documented status as a verdict", () => {
    expect(verdictOf("Valid")).toBe("valid");
    expect(verdictOf("catch-all")).toBe("risky");
    expect(verdictOf("unknown")).toBe("risky");
    for (const status of ["invalid", "spamtrap", "abuse", "do_not_mail"])
      expect(verdictOf(status)).toBe("invalid");
    expect(verdictOf("something new")).toBeNull();
  });
});
