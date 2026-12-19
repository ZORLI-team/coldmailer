// CR-123 PERF-15: the hashed build files are cached for good; the page that
// names them is not, so a deploy is picked up on the next load.
import { createHash } from "node:crypto";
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

  it("CR-144 scripts run only from the app itself and index.html's theme script, by its hash", () => {
    const page = readFileSync(join(process.cwd(), "index.html"), "utf8");
    const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script\s*>/gi)].map(
      (match) => match[1] ?? "",
    );
    expect(inline).toHaveLength(1);
    const hash = createHash("sha256")
      .update(inline[0] ?? "")
      .digest("base64");
    const policy = /Content-Security-Policy: (.*)/.exec(headers)?.[1] ?? "";
    expect(policy).toContain(`script-src 'self' 'sha256-${hash}'`);
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("unsafe-eval");
  });
});
