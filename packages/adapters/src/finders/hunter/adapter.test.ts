// T-050: what the Hunter adapter asks Hunter, and the registry entry that
// keeps it off until a workspace adds its own key (AC-F039-1, AC-F039-2).
import { createFakeHunter, FAKE_HUNTER_KEY } from "@ce/testing/fakes/hunter";
import { describe, expect, it } from "vitest";
import { adapterRegistry } from "../../registry.ts";
import { normalizeAddress } from "../address.ts";
import { createHunterAdapter, foundOf } from "./adapter.ts";
import { HUNTER_API_KEY_SECRET, HUNTER_FINDER_URL } from "./manifest.ts";

describe("Hunter finder adapter", () => {
  it("AC-F039-2 is a finder adapter in the registry that reads its key from the workspace vault and never sends mail", () => {
    expect(adapterRegistry.list("finder").map((entry) => entry.id)).toEqual(["hunter"]);
    expect(adapterRegistry.find("hunter")).toMatchObject({
      kind: "finder",
      secrets: [HUNTER_API_KEY_SECRET],
      allowedFor: ["finding"],
    });
  });

  it("AC-F039-1 asks the Email Finder with the domain and names, the key in a header and never in the address", async () => {
    const fake = createFakeHunter();
    fake.know("lumenworks.example", "Arjun Mehta", "arjun.mehta@lumenworks.example", 88.4);
    const adapter = adapterRegistry.create("finder", "hunter", {
      config: {},
      apiKey: FAKE_HUNTER_KEY,
      fetch: fake.fetch,
    });
    const query = {
      domain: "lumenworks.example",
      firstName: "Arjun",
      lastName: "Mehta",
      fullName: "Arjun Mehta",
    };
    expect(await adapter.find(query)).toEqual({
      address: "arjun.mehta@lumenworks.example",
      confidence: 88,
    });
    expect(fake.searches).toEqual([
      { domain: "lumenworks.example", first_name: "Arjun", last_name: "Mehta" },
    ]);
    expect(fake.requested[0]?.startsWith(HUNTER_FINDER_URL)).toBe(true);
    expect(fake.requested.join(" ")).not.toContain(FAKE_HUNTER_KEY);
  });

  it("AC-F039-1 asks by full name when only one name is known", async () => {
    const fake = createFakeHunter();
    fake.know("kilnandco.example", "Owen", "owen@kilnandco.example");
    const adapter = createHunterAdapter({ config: {}, apiKey: FAKE_HUNTER_KEY, fetch: fake.fetch });
    const found = await adapter.find({
      domain: "kilnandco.example",
      firstName: "Owen",
      lastName: null,
      fullName: "Owen",
    });
    expect(found).toEqual({ address: "owen@kilnandco.example", confidence: null });
    expect(fake.searches).toEqual([{ domain: "kilnandco.example", full_name: "Owen" }]);
  });

  it("reads an answer's address only at the domain asked, with the score within 0 to 100", () => {
    expect(foundOf({ email: "A@x.example", score: 140 }, "x.example")).toEqual({
      address: "a@x.example",
      confidence: 100,
    });
    expect(foundOf({ email: "not an address", score: 1 }, "x.example")).toBeNull();
    expect(foundOf({ email: null }, "x.example")).toBeNull();
  });
});

describe("normalizeAddress", () => {
  it("AC-F039-2 reads well-formed addresses lower case and refuses the rest", () => {
    expect(normalizeAddress(" Lena.Fischer@LumenWorks.example ")).toBe(
      "lena.fischer@lumenworks.example",
    );
    for (const bad of [
      "",
      "lena",
      "@lumenworks.example",
      "lena@",
      "le na@lumenworks.example",
      "lena@@lumenworks.example",
      ".lena@lumenworks.example",
      "lena..f@lumenworks.example",
      "lena@localhost",
      "lena@192.168.0.1",
      `${"a".repeat(65)}@lumenworks.example`,
    ])
      expect(normalizeAddress(bad)).toBeNull();
  });
});
