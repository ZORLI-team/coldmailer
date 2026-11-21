import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readPublishedPages } from "../src/lib/docs-loader.ts";
import { PUBLISHED_DOCS } from "../src/lib/published-docs.ts";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));

describe("docs loader", () => {
  it("AC-F054-2 builds each page from the docs file as it is now, so docs changes ship with the code", () => {
    const copy = mkdtempSync(join(tmpdir(), "site-repo-"));
    for (const doc of PUBLISHED_DOCS) cpSync(join(REPO, doc.source), join(copy, doc.source));
    writeFileSync(
      join(copy, "docs/self-hosting/upgrades.md"),
      "# Upgrades, edited\n\nA new first paragraph.\n\nSee [the guide](README.md).\n",
    );
    const pages = readPublishedPages(copy);
    const upgrades = pages.find((page) => page.slug === "docs/self-hosting/upgrades");
    expect(upgrades?.title).toBe("Upgrades, edited");
    expect(upgrades?.body).toContain("[the guide](/docs/self-hosting/)");
    const home = pages.find((page) => page.slug === "docs");
    expect(home?.body).toContain(
      "[Upgrades, edited](/docs/self-hosting/upgrades/): A new first paragraph.",
    );
    expect(pages.map((page) => page.slug)).toEqual(["docs", ...PUBLISHED_DOCS.map((d) => d.slug)]);
    expect(dirname(PUBLISHED_DOCS[0]?.source ?? "")).toBe("docs/self-hosting");
  });
});
