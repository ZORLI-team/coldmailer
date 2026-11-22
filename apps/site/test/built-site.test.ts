/**
 * Checks of the built site in dist/ (`pnpm test` runs `astro build` first):
 * static files only, @ce/ui tokens and fonts, pages from docs/, nothing from
 * outside, no legal drafts, and no broken links.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkLinks } from "../scripts/check-links.mjs";
import { pageParts } from "../src/lib/markdown.ts";
import { PUBLISHED_DOCS, pathOf } from "../src/lib/published-docs.ts";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const UI = join(REPO, "packages/ui");

/** Every file under `dir`, as paths relative to dist. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [relative(DIST, path)];
  });
}

const all = files(DIST);
const read = (file: string) => readFileSync(join(DIST, file), "utf8");
const html = all.filter((file) => file.endsWith(".html"));
const css = all.filter((file) => file.endsWith(".css"));
const scripts = all.filter((file) => /\.(m?js)$/.test(file));
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pageFor = (slug: string) => read(join(pathOf(slug), "index.html"));

describe("the built site", () => {
  it("AC-F054-1 builds to static files only: pages, styles, scripts, fonts and images", () => {
    expect(html).toContain("index.html");
    expect(html).toContain("404.html");
    expect(html).toContain("changelog/index.html");
    const kinds = new Set(all.map((file) => file.split(".").pop()));
    for (const kind of kinds)
      expect([
        "html",
        "css",
        "js",
        "woff2",
        "png",
        "svg",
        "txt",
        "json",
        "pf_meta",
        "pf_fragment",
        "pf_index",
        "pagefind",
        "wasm",
      ]).toContain(kind);
    expect(all.some((file) => file.startsWith("_worker") || file.includes("server"))).toBe(false);
  });

  it("AC-F054-1 uses @ce/ui's tokens in both themes and its self-hosted fonts", () => {
    const styles = css.map(read).join("\n");
    const tokens = readFileSync(join(UI, "src/tokens/tokens.css"), "utf8");
    for (const name of new Set(tokens.match(/--[a-z0-9-]+(?=:)/g) ?? []))
      expect(styles, name).toContain(`${name}:`);
    expect(styles).toMatch(/\[data-theme=["']?dark["']?\]/);
    for (const font of ["HankenGrotesk-Variable", "Newsreader-Variable"]) {
      const built = all.find((file) => file.includes(font) && file.endsWith(".woff2"));
      expect(built, font).toBeDefined();
      expect(readFileSync(join(DIST, built ?? ""))).toEqual(
        readFileSync(join(UI, `fonts/${font}.woff2`)),
      );
    }
    expect(styles).toContain("--sl-font:var(--font-sans)");
    for (const page of ["index.html", "docs/index.html"])
      expect(read(page)).toMatch(/<link rel="stylesheet" href="\/_astro\/[^"]+\.css"/);
  });

  it("CL-UI-01 the site's own styles and pages use tokens, not raw colours", () => {
    const source = fileURLToPath(new URL("../src", import.meta.url));
    const own = readdirSync(source, { recursive: true, encoding: "utf8" }).filter((file) =>
      /\.(css|astro)$/.test(file),
    );
    expect(own.length).toBeGreaterThan(3);
    for (const file of own) {
      const text = readFileSync(join(source, file), "utf8");
      expect(text, file).not.toMatch(/#[0-9a-f]{3,8}\b(?![-\w])|\b(rgba?|hsla?|oklch)\(/i);
    }
  });

  it("AC-F054-2 publishes a page for every listed docs file, titled from its Markdown", () => {
    for (const doc of PUBLISHED_DOCS) {
      const { title } = pageParts(readFileSync(join(REPO, doc.source), "utf8"), doc.slug);
      expect(pageFor(doc.slug), doc.source).toMatch(
        new RegExp(`<h1 id="_top"[^>]*>${escape(title.replaceAll("&", "&amp;"))}</h1>`),
      );
    }
    const home = pageFor("docs");
    for (const doc of PUBLISHED_DOCS) expect(home).toContain(`href="${pathOf(doc.slug)}"`);
  });

  it("AC-F054-2 leaves the legal drafts, the plan and the gate notes off the site (CR-095)", () => {
    expect(all.filter((file) => /legal|privacy|terms|plan\/|gates/i.test(file))).toEqual([]);
    for (const page of html) {
      expect(read(page), page).not.toContain("DRAFT: not legal advice");
      expect(read(page), page).not.toContain("Acceptable use policy");
    }
  });

  it("AC-F054-3 loads no script, stylesheet, font, image or frame from another host", () => {
    const outside =
      /<(script|link|img|iframe|source|video|audio)\b[^>]*\s(src|href|srcset)="(https?:)?\/\//i;
    for (const page of html) expect(read(page), page).not.toMatch(outside);
    for (const file of css) {
      expect(read(file), file).not.toMatch(/url\(\s*["']?(https?:)?\/\//i);
      expect(read(file), file).not.toMatch(/@import\s+(url\()?["']?(https?:)?\/\//i);
    }
  });

  it("AC-F054-3 has no analytics, outside fonts or tracking anywhere in the build", () => {
    const known =
      /google-analytics|googletagmanager|gtag\(|fonts\.googleapis|fonts\.gstatic|plausible\.io|segment\.com|cdn\.jsdelivr|unpkg\.com|cloudflareinsights|hotjar|sentry/i;
    for (const file of [...html, ...css, ...scripts]) expect(read(file), file).not.toMatch(known);
  });

  it("every link, image, script and #fragment on the site resolves (link checker)", () => {
    expect(existsSync(DIST)).toBe(true);
    expect(checkLinks(DIST)).toEqual([]);
  });
});
