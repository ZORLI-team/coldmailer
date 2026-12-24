// CR-180: signals a workspace defines, found in stored pages. Tried for two
// unlike products (a tool for developers, software for dentists), so
// neither's market is in the code. Fake pages only.
import { describe, expect, it } from "vitest";
import { RESEARCH_SNIPPET_MAX_CHARACTERS } from "../constants/index.ts";
import { newId } from "../ids/index.ts";
import {
  detectOwnSignals,
  isOwnSignalId,
  isSiteSignalCode,
  SITE_SIGNAL_CODES,
  signalDomainOf,
  type OwnSignal,
  type OwnSignalPage,
} from "./index.ts";

const own = (terms: Partial<OwnSignal>): OwnSignal => ({
  id: newId("sgn"),
  version: 1,
  name: "A signal",
  words: [],
  addresses: [],
  inFirstEmails: false,
  ...terms,
});

const page = (html: string, text = ""): OwnSignalPage => ({
  url: "https://acme.example/",
  title: "Acme",
  html,
  text,
  hash: "a".repeat(64),
  fetchedAt: 1_700_000_000_000,
  rendered: false,
});

const quoteOf = (terms: Partial<OwnSignal>, ...pages: OwnSignalPage[]) =>
  detectOwnSignals([own(terms)], pages)[0]?.source?.quote ?? null;

describe("own site signals", () => {
  it("CR-180 finds a developer tool's signals and a dentist product's, quoting what matched", () => {
    const docs = page(
      `<a class="nav" href="https://www.codehost.example/acme">Source</a>`,
      "Read the SDK reference\nInstall with one command",
    );
    expect(quoteOf({ addresses: ["codehost.example"] }, docs)).toBe(
      `<a class="nav" href="https://www.codehost.example/acme">`,
    );
    expect(quoteOf({ words: ["sdk"] }, docs)).toBe("Read the SDK reference");

    const clinic = page(
      `<iframe src='//book.patientportal.example/w?id=1'></iframe>`,
      "Our treatments\nDental implants and whitening\nOpen on Saturdays",
    );
    expect(quoteOf({ words: ["braces", "dental implants"] }, clinic)).toBe(
      "Dental implants and whitening",
    );
    expect(quoteOf({ addresses: ["patientportal.example"] }, clinic)).toBe(
      `<iframe src='//book.patientportal.example/w?id=1'>`,
    );
  });

  it("CR-180 matches whole words only, in any case, across folded spaces and either apostrophe", () => {
    const text = "Implantation studies\nWe’re open late\nC++ and Café Noir\nfree\n trial";
    expect(quoteOf({ words: ["implant"] }, page("", text))).toBeNull();
    expect(quoteOf({ words: ["implantation"] }, page("", text))).toBe("Implantation studies");
    expect(quoteOf({ words: ["we're open"] }, page("", text))).toBe("We’re open late");
    expect(quoteOf({ words: ["c++"] }, page("", text))).toBe("C++ and Café Noir");
    expect(quoteOf({ words: ["caf"] }, page("", text))).toBeNull();
    expect(quoteOf({ words: ["free trial"] }, page("", text))).toBe("free trial");
    expect(quoteOf({ words: ["歯科"] }, page("", "渋谷歯科医院"))).toBe("渋谷歯科医院");
  });

  it("CR-180 takes typed words literally, never as a pattern", () => {
    expect(quoteOf({ words: ["a.c", "(x|y)*", "[z]"] }, page("", "abc x z"))).toBeNull();
    expect(quoteOf({ words: ["24/7 - (free)"] }, page("", "Call 24/7 - (free) now"))).toBe(
      "Call 24/7 - (free) now",
    );
  });

  it("CR-180 an address matches its domain and subdomains, in links and loads, not in text or comments", () => {
    const at = (html: string) => quoteOf({ addresses: ["codehost.example"] }, page(html, html));
    expect(at(`<script src=https://cdn.codehost.example/a.js></script>`)).not.toBeNull();
    expect(at(`<a href="https://notcodehost.example/">x</a>`)).toBeNull();
    expect(at(`<a href="https://codehost.example.evil.example/">x</a>`)).toBeNull();
    expect(at(`<p>codehost.example</p>`)).toBeNull();
    expect(at(`<!-- <a href="https://codehost.example/">x</a> -->`)).toBeNull();
  });

  it("CR-180 answers the first page that shows it, and absent with no source otherwise", () => {
    const [seen, unseen] = detectOwnSignals(
      [own({ words: ["whitening"] }), own({ words: ["orthodontics"] })],
      [page("", "Home"), { ...page("", "Whitening"), url: "https://acme.example/care" }],
    );
    expect(seen).toMatchObject({ present: true, source: { url: "https://acme.example/care" } });
    expect(unseen).toMatchObject({ present: false, source: null });
  });

  it("CR-180 a quote from a long line stays within RESEARCH_SNIPPET_MAX_CHARACTERS and holds the match", () => {
    const filler = "word ".repeat(RESEARCH_SNIPPET_MAX_CHARACTERS);
    const quote = quoteOf({ words: ["whitening"] }, page("", `${filler}whitening ${filler}`)) ?? "";
    expect(quote).toContain("whitening");
    expect(quote.length).toBeLessThanOrEqual(RESEARCH_SNIPPET_MAX_CHARACTERS);
    expect(quote.startsWith("word") && quote.endsWith("word")).toBe(true);
  });

  it("CR-180 stays quick on a page made of unclosed comments and spaces", () => {
    const html = `${"<!--".repeat(200_000)}href=${" ".repeat(200_000)}`;
    const started = Date.now();
    expect(quoteOf({ addresses: ["codehost.example"] }, page(html, html))).toBeNull();
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("CR-180 reads a domain as people paste it, and refuses anything narrower or not a domain", () => {
    expect(signalDomainOf(" https://www.CodeHost.example/ ")).toBe("codehost.example");
    expect(signalDomainOf("codehost.example")).toBe("codehost.example");
    expect(signalDomainOf("Bücher.example")).toBe("bücher.example");
    for (const typed of [
      "",
      "codehost",
      "codehost.example/acme",
      "codehost.example:8080",
      "a b.c",
      "10.0.0.1",
    ])
      expect(signalDomainOf(typed), typed).toBeNull();
  });

  it("CR-180 an own signal's id is never a catalog code", () => {
    const id = newId("sgn");
    expect(isOwnSignalId(id)).toBe(true);
    expect(isSiteSignalCode(id)).toBe(false);
    expect(SITE_SIGNAL_CODES.some(isOwnSignalId)).toBe(false);
  });
});
