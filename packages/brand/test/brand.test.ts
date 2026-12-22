import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brandVite, FAVICON_PATH, iconSvg } from "../build.js";
import {
  BRAND,
  brandProblems,
  DEFAULT_RESOURCE_PREFIX,
  docsUrl,
  FORMER_NAMES,
  type BrandConfig,
} from "../src/index.ts";

const valid: BrandConfig = {
  name: "Acme Mail",
  mark: "",
  tagline: "Mail.",
  description: "Mail for Acme.",
  slug: "acme-mail",
  repositoryUrl: "https://git.example.com/acme/mail",
  docsBranch: "main",
  siteUrl: "https://mail.example.com",
};

describe("brand", () => {
  it("CR-120 the shipped brand is valid, and neither name is one it used to have", () => {
    expect(brandProblems(BRAND)).toEqual([]);
    expect(FORMER_NAMES).not.toContain(BRAND.name);
    expect(FORMER_NAMES).not.toContain(BRAND.slug);
    expect(Object.isFrozen(BRAND)).toBe(true);
  });

  it("CR-120 accepts another brand and names each mistake", () => {
    expect(brandProblems(valid)).toEqual([]);
    const problems = brandProblems({
      ...valid,
      name: " ",
      slug: "Acme Mail",
      repositoryUrl: "http://example.com/",
      siteUrl: "not a url",
      tagline: "<b>bold</b>",
    });
    expect(problems).toEqual([
      "name is empty",
      "tagline has a line break or an angle bracket",
      "slug must be lowercase letters, digits and hyphens, starting with a letter",
      "repositoryUrl must be an https address",
      "repositoryUrl must not end with /",
      "siteUrl must be an https address or null",
    ]);
  });

  it("CR-120 links into the repository's docs branch", () => {
    expect(docsUrl("docs/self-hosting/README.md")).toBe(
      `${BRAND.repositoryUrl}/blob/${BRAND.docsBranch}/docs/self-hosting/README.md`,
    );
    expect(docsUrl("/README.md")).toBe(`${BRAND.repositoryUrl}/blob/${BRAND.docsBranch}/README.md`);
  });

  it("CR-120 keeps the resource prefix fixed whatever the brand, and the setup script agrees", () => {
    expect(DEFAULT_RESOURCE_PREFIX).toBe("coldmailer");
    const script = readFileSync(
      new URL("../../../scripts/setup-cloudflare/run.mjs", import.meta.url),
      "utf8",
    );
    expect(script).toContain(`export const DEFAULT_PREFIX = "${DEFAULT_RESOURCE_PREFIX}";`);
  });

  it("CR-120 hands one logo to the builds and names the product in HTML", () => {
    expect(iconSvg()).toBe(readFileSync(new URL("../assets/icon.svg", import.meta.url), "utf8"));
    expect(iconSvg()).toMatch(/^<svg /);
    expect(iconSvg()).toContain(`aria-label="${BRAND.name}"`);
    const plugin = brandVite();
    expect(plugin.transformIndexHtml.handler("<title>%BRAND_NAME%</title>")).toBe(
      `<title>${BRAND.name}</title>`,
    );
    const emitted: { fileName: string; source: string }[] = [];
    plugin.generateBundle.call({
      emitFile: (file) => {
        emitted.push(file);
        return file.fileName;
      },
    });
    expect(emitted).toEqual([
      { type: "asset", fileName: FAVICON_PATH.slice(1), source: iconSvg() },
    ]);
  });
});
