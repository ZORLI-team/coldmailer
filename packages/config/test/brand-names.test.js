// @ts-check
/**
 * The product's name comes from the brand config (CR-120), so a rename is one
 * edit (CR-149). This fails on the name written out in the shipped sources of
 * the app, the site, the API and @ce/ui, and on a name the product used to
 * have (FORMER_NAMES) in those sources or in the current docs.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./helpers.js";
import { offending, SHIPPED } from "./shipped-sources.js";

/** @param {string} file */
const brandSource = (file) => readFileSync(join(repoRoot, "packages/brand/src", file), "utf8");

/**
 * A text field of the brand config. This package may not import @ce/brand
 * (docs/ARCHITECTURE.md, import rules), so it reads the file.
 * @param {string} field
 */
function brandField(field) {
  const value = new RegExp(`^  ${field}: "([^"]+)",$`, "m").exec(brandSource("config.ts"))?.[1];
  if (value === undefined) throw new Error(`packages/brand/src/config.ts has no ${field}`);
  return value;
}

const NAME = brandField("name");
const SLUG = brandField("slug");
const FORMER_NAMES = [
  ...(
    /FORMER_NAMES.*?freeze\(\[([^\]]*)\]/.exec(brandSource("identifiers.ts"))?.[1] ?? ""
  ).matchAll(/"([^"]+)"/g),
].map((match) => match[1] ?? "");

/** @param {string} text */
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether `line` uses `name` as the product's name: the word itself, not a
 * part of an identifier (`coldmailer:vault:…`, `coldmailer-setup-check`,
 * `Coldmailer-Signature`) or of an address (`api.coldmailer.example`,
 * `hooks.example.com/coldmailer`). A capitalised name matches as written, so
 * the ordinary word "footnote" is not the former name "Footnote"; a lowercase
 * one matches in any case.
 * @param {string} line
 * @param {string} name
 */
function namesProduct(line, name) {
  const flags = name === name.toLowerCase() ? "i" : "";
  return new RegExp(`(^|[^\\w.:/-])${escaped(name)}(?![\\w:-]|\\.\\w)`, flags).test(line);
}

/**
 * The docs people read today. The plan, gates, reviews, research and
 * changelogs are records of their time and keep the names they were written with.
 */
const LIVING_DOCS = [
  ...readdirSync(repoRoot).filter((name) => name.endsWith(".md") && name !== "CHANGELOG.md"),
  ...["docs", "design/system"].flatMap((dir) =>
    readdirSync(join(repoRoot, dir), { recursive: true, encoding: "utf8" })
      .filter((name) => /\.(md|html)$/.test(name) && !name.endsWith("CHANGELOG.md"))
      .map((name) => `${dir}/${name}`),
  ),
].filter((file) => !/^docs\/(plan|gates|reviews|research)\//.test(file));

/**
 * A Markdown file's lines that call the product by `name`. Code is left out
 * when it is a command or the bare word (resource names); a prompt that names
 * the product inside a sentence still counts.
 * @param {string} file
 * @param {string} name
 */
function docLinesNaming(file, name) {
  let fenced = false;
  return offending(file, (line) => {
    if (/^\s*```/.test(line)) fenced = !fenced;
    return !fenced && namesProduct(line.replaceAll(`\`${name}\``, ""), name);
  });
}

describe("one central place for the product's name", () => {
  it("CR-149 reads the brand's names", () => {
    expect(FORMER_NAMES).toContain("Footnote");
    expect(FORMER_NAMES).not.toContain(NAME);
  });

  it.each([NAME, SLUG, ...FORMER_NAMES])(
    "CR-120 %s comes from @ce/brand, never written out as the product's name",
    (name) => {
      const written = SHIPPED.flatMap((file) =>
        offending(file, (line) => namesProduct(line, name)),
      );
      expect(written).toEqual([]);
    },
  );

  it.each(FORMER_NAMES)("CR-149 no current doc calls the product %s", (name) => {
    expect(LIVING_DOCS).toContain("docs/guide/getting-started.md");
    expect(LIVING_DOCS.flatMap((file) => docLinesNaming(file, name))).toEqual([]);
  });

  it("CR-120 the repository and docs links come from @ce/brand", () => {
    const repository = new URL(brandField("repositoryUrl")).pathname.toLowerCase();
    const links = (/** @type {string} */ line) => line.toLowerCase().includes(repository);
    expect(SHIPPED.flatMap((file) => offending(file, links))).toEqual([]);
  });

  it("CR-120 the check catches what it is for", () => {
    expect(namesProduct('title: "coldmailer needs a look"', "coldmailer")).toBe(true);
    expect(namesProduct("In coldmailer, draft an offer", "coldmailer")).toBe(true);
    expect(namesProduct('const KEY_INFO = "coldmailer:tracking-token:1";', "coldmailer")).toBe(
      false,
    );
    expect(namesProduct('eventId: "Coldmailer-Event-Id",', "coldmailer")).toBe(false);
    expect(namesProduct('example: "https://hooks.example.com/coldmailer",', "coldmailer")).toBe(
      false,
    );
    expect(namesProduct('zoneName: "track.coldmailer.example",', "coldmailer")).toBe(false);
  });
});
