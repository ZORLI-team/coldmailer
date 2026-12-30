// How domains (T-047) and email addresses (T-050) are normalised.
import { describe, expect, it } from "vitest";
import { hostOfSite, normalizeAddress, normalizeDomain, normalizeSite } from "./index.ts";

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

describe("normalizeSite", () => {
  it("CR-258 knows someone by their own page on a shared site, however it is written", () => {
    const same: Record<string, string[]> = {
      "youtube.com/@copperleaf": [
        "https://www.youtube.com/@Copperleaf/videos?view=0",
        "m.youtube.com/@copperleaf",
      ],
      "youtube.com/channel/UCabCD": ["https://youtube.com/channel/UCabCD"],
      "instagram.com/joe.smith": ["instagram.com/Joe.Smith/"],
      "x.com/copperleaf": ["https://twitter.com/copperleaf/status/1", "x.com/Copperleaf"],
      "medium.com/@ana": ["https://medium.com/@ana/a-post-123"],
      "linkedin.com/company/acme": ["https://www.linkedin.com/company/acme/about/"],
      "facebook.com/joesplumbing": ["facebook.com/JoesPlumbing"],
      "etsy.com/shop/kiln": ["https://www.etsy.com/shop/Kiln?ref=x"],
    };
    for (const [site, inputs] of Object.entries(same))
      for (const input of inputs) expect(normalizeSite(input), input).toBe(site);
    expect(hostOfSite("youtube.com/@copperleaf")).toBe("youtube.com");
  });

  it("CR-258 leaves every other address its domain", () => {
    for (const [input, domain] of [
      ["https://www.northwind.example/about", "northwind.example"],
      ["https://www.youtube.com/watch?v=1", "youtube.com"],
      ["youtube.com", "youtube.com"],
      ["https://instagram.com/p/abc", "instagram.com"],
      ["https://facebook.com/profile.php?id=1", "facebook.com"],
      ["ana.substack.com/p/post", "ana.substack.com"],
      ["https://x.com/%E0%A4%A", "x.com"],
    ])
      expect(normalizeSite(input ?? ""), input).toBe(domain);
    expect(normalizeSite("two words.example")).toBeNull();
  });
});
