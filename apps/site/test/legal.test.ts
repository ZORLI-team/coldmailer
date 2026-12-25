import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { missingDetails } from "../scripts/check-ready.mjs";
import { address } from "../src/lib/details.ts";
import { legalHtml } from "../src/lib/legal.ts";

const policy = new Map([["PAGE_CACHE_DAYS", "30"]]);
const details = {
  LEGAL_NAME: "Bright & Side Ltd",
  LEGAL_ADDRESS: "1 Example Street",
  LEGAL_EMAIL: "legal@brightside.example",
  LEGAL_LAW: "Ireland",
};

/** A build folder whose one page holds `html`. */
function build(html: string): string {
  const dist = mkdtempSync(join(tmpdir(), "site-dist-"));
  writeFileSync(join(dist, "index.html"), html);
  return dist;
}

describe("legal pages", () => {
  it("AC-F054-2 fills in the company's details, as text, and policy numbers", () => {
    const html = legalHtml(
      "<p>{{company}}, {{address}}, {{law}}: {{email}}, {{PAGE_CACHE_DAYS}} days</p>",
      policy,
      details,
    );
    expect(html).toBe(
      '<p>Bright &amp; Side Ltd, 1 Example Street, Ireland: <a href="mailto:legal@brightside.example">legal@brightside.example</a>, 30 days</p>',
    );
  });

  it("AC-F054-2 points links between the legal files at their pages", () => {
    expect(legalHtml('<a href="privacy-policy.md">x</a>', policy, details)).toBe(
      '<a href="/privacy/">x</a>',
    );
  });

  it("fails the build on a value nobody defines", () => {
    expect(() => legalHtml("{{NO_SUCH_DAYS}}", policy, details)).toThrow(/NO_SUCH_DAYS/);
  });

  it("marks each missing detail, and the deploy check names it", () => {
    const html = legalHtml("{{company}} {{company}} {{email}}", policy, { LEGAL_NAME: " " });
    expect(html).toContain("[company name]");
    expect(missingDetails(build(html))).toEqual(["LEGAL_EMAIL", "LEGAL_NAME"]);
    expect(missingDetails(build(legalHtml("{{company}}", policy, details)))).toEqual([]);
  });
});

describe("the site's addresses", () => {
  it("takes an https address without its closing slash, and refuses anything else", () => {
    expect(address("APP_URL", { APP_URL: "https://app.example.com/" })).toBe(
      "https://app.example.com",
    );
    expect(address("APP_URL", {})).toBeUndefined();
    expect(() => address("APP_URL", { APP_URL: "app.example.com" })).toThrow(/APP_URL/);
  });
});
