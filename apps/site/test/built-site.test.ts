/**
 * Checks of the built site in dist/ (`pnpm test` runs `astro build` first):
 * static files only, @ce/ui tokens and fonts, the landing page and the legal
 * pages from docs/legal/ and no others, nothing from outside, no broken links.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkLinks } from "../scripts/check-links.mjs";
import { LEGAL_PAGES } from "../src/lib/legal.ts";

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

describe("the built site", () => {
  it("AC-F054-1 builds to static files only: pages, styles, scripts, fonts and images", () => {
    expect(html.toSorted()).toEqual(
      [
        "404.html",
        "index.html",
        ...LEGAL_PAGES.map((page) => `${page.slug}/index.html`),
      ].toSorted(),
    );
    const kinds = new Set(all.map((file) => file.split(".").pop()));
    for (const kind of kinds)
      expect(["html", "css", "js", "woff2", "png", "svg", "txt", "_headers"]).toContain(kind);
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
    for (const page of html)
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

  it("AC-F054-2 publishes each legal page from its file in docs/legal/, section by section", () => {
    for (const page of LEGAL_PAGES) {
      const source = readFileSync(join(REPO, "docs/legal", page.file), "utf8");
      const built = read(`${page.slug}/index.html`);
      expect(built, page.file).toMatch(new RegExp(`<h1[^>]*>${page.title}</h1>`));
      const sections = source.match(/^## .+$/gm) ?? [];
      expect(sections.length).toBeGreaterThan(3);
      expect(built.match(/<h2 id=/g), page.file).toHaveLength(sections.length);
      expect(built, page.file).not.toMatch(/\{\{|%7B/);
      expect(built, page.file).not.toMatch(/href="(?!https:)[^"]*\.md"/);
    }
  });

  it("AC-F054-2 leaves the unfinished data processing addendum off the site", () => {
    for (const page of html) expect(read(page), page).not.toMatch(/addendum|DRAFT/);
  });

  it("links every legal page from every page", () => {
    for (const page of html)
      for (const { slug } of LEGAL_PAGES) expect(read(page), page).toContain(`href="/${slug}/"`);
  });

  it("AC-F054-3 loads no script, stylesheet, font, image or frame from another host", () => {
    // A canonical link names the site's own address; the browser never loads it.
    const outside =
      /<(?!link rel="canonical")(script|link|img|iframe|source|video|audio)\b[^>]*\s(src|href|srcset)="(https?:)?\/\//i;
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

  it("AC-F054-3 asks Cloudflare not to hide email addresses behind a script", () => {
    for (const page of html)
      expect(read(page), page).toMatch(
        /<main id="main">\s*<!--email_off-->[\s\S]*<!--\/email_off-->\s*<\/main>/,
      );
  });

  it("every link, image, script and #fragment on the site resolves (link checker)", () => {
    expect(existsSync(DIST)).toBe(true);
    expect(checkLinks(DIST)).toEqual([]);
  });
});
