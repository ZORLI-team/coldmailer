// T-047: what the Exa adapter asks Exa, and the registry entry that keeps it
// off until a workspace adds its own key (AC-F036-3).
import { DISCOVERY_RESULTS_MAX } from "@ce/core/constants";
import { createFakeExa, FAKE_EXA_KEY } from "@ce/testing/fakes/exa";
import { describe, expect, it } from "vitest";
import { adapterRegistry } from "../../registry.ts";
import { normalizeDomain } from "../domain.ts";
import { createExaAdapter } from "./adapter.ts";
import { EXA_API_KEY_SECRET, EXA_SEARCH_URL } from "./manifest.ts";

describe("Exa discovery adapter", () => {
  it("AC-F036-3 is a discovery adapter in the registry that reads its key from the workspace vault and never sends mail", () => {
    expect(adapterRegistry.list("discovery").map((entry) => entry.id)).toEqual(["exa"]);
    const manifest = adapterRegistry.find("exa");
    expect(manifest).toMatchObject({ kind: "discovery", secrets: [EXA_API_KEY_SECRET] });
    expect(manifest?.allowedFor).toEqual(["discovery"]);
  });

  it("AC-F036-3 searches Exa's company category with the key, the words and a capped number of results", async () => {
    const fake = createFakeExa([{ url: "https://kilnandco.example", title: "Kiln and Co" }]);
    const adapter = adapterRegistry.create("discovery", "exa", {
      config: {},
      apiKey: FAKE_EXA_KEY,
      fetch: fake.fetch,
    });
    const found = await adapter.search({ text: "design studios", limit: 500 });
    expect(found).toEqual([
      { name: "Kiln and Co", domain: "kilnandco.example", url: "https://kilnandco.example" },
    ]);
    expect(fake.requested).toEqual([EXA_SEARCH_URL]);
    expect(fake.searches).toEqual([
      {
        query: "design studios",
        type: "auto",
        category: "company",
        numResults: DISCOVERY_RESULTS_MAX,
      },
    ]);
  });

  it("keeps an http address only as its https domain", async () => {
    const fake = createFakeExa([{ url: "http://fieldnote.example/x", title: "Fieldnote" }]);
    const adapter = createExaAdapter({ config: {}, apiKey: FAKE_EXA_KEY, fetch: fake.fetch });
    expect(await adapter.search({ text: "x", limit: 1 })).toEqual([
      { name: "Fieldnote", domain: "fieldnote.example", url: "https://fieldnote.example/" },
    ]);
  });
});

describe("normalizeDomain", () => {
  it("AC-F036-1 writes a domain from a bare name, an address or www., lower case", () => {
    expect(normalizeDomain(" Copperleaf.EXAMPLE ")).toBe("copperleaf.example");
    expect(normalizeDomain("https://www.northwind.example/about?x=1")).toBe("northwind.example");
    expect(normalizeDomain("http://lumen.example:8080")).toBe("lumen.example");
    expect(normalizeDomain("www.kilnandco.co.uk.")).toBe("kilnandco.co.uk");
    expect(normalizeDomain("xn--bcher-kva.example")).toBe("xn--bcher-kva.example");
    expect(normalizeDomain("bücher.example")).toBe("xn--bcher-kva.example");
  });

  it("AC-F036-1 names no domain for empty text, IP addresses, local names, single labels or other schemes", () => {
    for (const input of [
      "",
      "   ",
      "localhost",
      "printer.local",
      "intranet",
      "192.168.1.10",
      "[::1]",
      "ftp://files.example",
      "mailto:a@b.example",
      "user:pass@host.example",
      "two words.example",
      "-bad.example",
      "a.1",
    ])
      expect(normalizeDomain(input), input).toBeNull();
  });
});
