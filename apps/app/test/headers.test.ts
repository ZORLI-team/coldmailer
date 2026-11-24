// CR-123 PERF-15: the hashed build files are cached for good; the page that
// names them is not, so a deploy is picked up on the next load.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const headers = readFileSync(join(process.cwd(), "public/_headers"), "utf8");

describe("static file headers", () => {
  it("CR-123 PERF-15 caches /assets/ for a year as immutable, and nothing else", () => {
    const rules = headers.split(/\n(?=\/)/);
    const assets = rules.find((rule) => rule.startsWith("/assets/*"));
    expect(assets).toContain("Cache-Control: public, max-age=31536000, immutable");
    expect(rules.filter((rule) => rule.includes("immutable"))).toHaveLength(1);
  });
});
