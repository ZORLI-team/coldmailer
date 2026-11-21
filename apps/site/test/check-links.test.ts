import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkLinks } from "../scripts/check-links.mjs";

/** A tiny built site in a temporary folder. */
function site(pages: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "site-links-"));
  for (const [path, body] of Object.entries(pages)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  return dir;
}

describe("link checker", () => {
  it("passes links to pages, files and ids that exist, and skips other hosts", () => {
    const dir = site({
      "index.html":
        '<a href="/docs/">d</a><a href="docs/#intro">i</a><a href="#top">t</a><span id="top"></span><a href="https://example.com/x">x</a><link rel="stylesheet" href="/s.css"><a href="mailto:a@example.com">m</a>',
      "docs/index.html": '<h2 id="intro">I</h2><a href="../">home</a>',
      "s.css": "",
    });
    expect(checkLinks(dir)).toEqual([]);
  });

  it("reports missing pages, files and fragments with the page they are on", () => {
    const dir = site({
      "index.html": '<a href="/missing/">m</a><img src="/a.png"><a href="/docs/#nope">n</a>',
      "docs/index.html": '<h2 id="intro">I</h2><a href="#gone">g</a>',
    });
    expect(checkLinks(dir).sort()).toEqual([
      'docs/index.html: #gone names no id "gone"',
      "index.html: /a.png does not exist",
      'index.html: /docs/#nope names no id "nope"',
      "index.html: /missing/ does not exist",
    ]);
  });
});
