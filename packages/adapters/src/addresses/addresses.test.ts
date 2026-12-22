// How domains (T-047) and email addresses (T-050) are normalised.
import { describe, expect, it } from "vitest";
import { normalizeAddress, normalizeDomain } from "./index.ts";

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
