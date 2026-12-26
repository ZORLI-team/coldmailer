/**
 * People on one saved page of a company (AC-F039-1), read without a model:
 *
 * 1. schema.org `Person` entries in the page's JSON-LD (name, job title,
 *    email);
 * 2. team cards: a line that reads as a name followed by a line that reads
 *    as a job title, or both on one line ("Priya Shah, Head of Finance");
 * 3. the addresses at the company's domain the page shows (mailto links and
 *    plain text); one whose part before the `@` a pattern makes of a
 *    person's name, and of nobody else's there, becomes that person's address. A shared inbox (`info@`)
 *    is never made anyone's: it is only offered (CR-172).
 *
 * At most CONTACT_PAGE_PEOPLE_MAX people per page, in page order; names and
 * titles are cut to IMPORT_FIELD_MAX_CHARACTERS. The page stays untrusted:
 * nothing in it is followed, only read.
 */
import { CONTACT_PAGE_PEOPLE_MAX, IMPORT_FIELD_MAX_CHARACTERS } from "@ce/core/constants";
import { normalizeAddress } from "@ce/adapters/addresses";
import { pageText } from "../../offers/page/text.ts";
import { nameParts } from "./names.ts";
import { patternsOf } from "./patterns.ts";
import { isSharedAddress } from "./shared.ts";
import { isTitle } from "./titles.ts";

export interface PagePerson {
  readonly name: string;
  readonly title: string | null;
  /** Their address as the page shows it, or null. */
  readonly address: string | null;
}

export interface PageReading {
  readonly people: readonly PagePerson[];
  /** Every address at the domain the page shows, lower case. */
  readonly addresses: readonly string[];
}

const NAME_WORD = /^\p{Lu}[\p{L}'’.-]*$/u;
const MOST_NAME_WORDS = 4;
const LONGEST_NAME = 60;
/** Words that start headings, not names ("Our Team", "Meet Priya"). */
const NOT_NAMES: ReadonlySet<string> = new Set(
  "about our the meet team contact us we join careers services work news blog home people leadership who what how".split(
    " ",
  ),
);
const SEPARATOR = /\s+[,|–—-]\s+|,\s+/;
const ADDRESS = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const MOST_JSON_DEPTH = 6;

const cut = (text: string) =>
  text.replace(/\s+/g, " ").trim().slice(0, IMPORT_FIELD_MAX_CHARACTERS);

/** True when `line` reads as a person's name: two to four capitalised words, no title words. */
export function isName(line: string): boolean {
  const text = line.trim();
  if (text === "" || text.length > LONGEST_NAME || isTitle(text)) return false;
  const parts = text.split(/\s+/);
  if (parts.length < 2 || parts.length > MOST_NAME_WORDS) return false;
  return parts.every(
    (word) => NAME_WORD.test(word) && !NOT_NAMES.has(word.toLowerCase().replace(/[^a-z]/g, "")),
  );
}

/** The addresses at `domain` in the page: mailto links and plain text. */
export function addressesIn(html: string, domain: string): string[] {
  const found = new Set<string>();
  const decoded = html.replace(/&#64;|&commat;/gi, "@");
  for (const match of decoded.matchAll(ADDRESS)) {
    const address = normalizeAddress(match[0]);
    if (address !== null && address.endsWith(`@${domain}`)) found.add(address);
  }
  return [...found];
}

function textOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function isPerson(node: Record<string, unknown>): boolean {
  const type = node["@type"];
  return type === "Person" || (Array.isArray(type) && type.includes("Person"));
}

/** schema.org `Person` entries of the page's JSON-LD blocks. */
export function jsonLdPeople(html: string): PagePerson[] {
  const people: PagePerson[] = [];
  const walk = (node: unknown, depth: number): void => {
    if (depth > MOST_JSON_DEPTH || node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    const record = node as Record<string, unknown>;
    const name = textOf(record["name"]);
    if (isPerson(record) && name !== null) {
      const email = textOf(record["email"])?.replace(/^mailto:/i, "") ?? null;
      people.push({
        name: cut(name),
        title: textOf(record["jobTitle"]) === null ? null : cut(String(record["jobTitle"])),
        address: email === null ? null : normalizeAddress(email),
      });
    }
    for (const value of Object.values(record)) walk(value, depth + 1);
  };
  const blocks = html.matchAll(
    /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi,
  );
  for (const block of blocks) {
    try {
      walk(JSON.parse(block[1] ?? ""), 0);
    } catch {
      // A block that is not JSON holds no one we can read; the page's text is still read.
    }
  }
  return people;
}

/** Team cards in the page's visible text: a name line and a title line, or both on one line. */
export function cardPeople(html: string): PagePerson[] {
  const lines = pageText(html)
    .text.split("\n")
    .map((line) => line.trim());
  const people: PagePerson[] = [];
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at] ?? "";
    const [left = "", ...rest] = line.split(SEPARATOR);
    const right = rest.join(", ");
    if (rest.length > 0 && isName(left) && isTitle(right)) {
      people.push({ name: cut(left), title: cut(right), address: null });
      continue;
    }
    const next = lines[at + 1] ?? "";
    if (isName(line) && isTitle(next)) {
      people.push({ name: cut(line), title: cut(next), address: null });
      at += 1;
    }
  }
  return people;
}

/** Whether a pattern makes the address of the person's name. */
function fitsName(name: string, address: string): boolean {
  const parts = nameParts(name);
  return parts !== null && patternsOf(parts, address.slice(0, address.indexOf("@"))).length > 0;
}

/**
 * The address among `addresses` a pattern makes of the person's name, or
 * null. One that would fit someone else on the page too is nobody's: whose
 * `jsmith@` is, the page does not say (CR-222).
 */
function addressOf(
  name: string,
  addresses: readonly string[],
  names: readonly string[],
): string | null {
  return (
    addresses.find(
      (address) =>
        fitsName(name, address) &&
        !names.some(
          (other) => other.toLowerCase() !== name.toLowerCase() && fitsName(other, address),
        ),
    ) ?? null
  );
}

/** The people and addresses one saved page of the company at `domain` shows. */
export function readPage(html: string, domain: string): PageReading {
  const addresses = addressesIn(html, domain);
  const people = new Map<string, PagePerson>();
  const found = [...jsonLdPeople(html), ...cardPeople(html)];
  const names = found.map(({ name }) => name);
  for (const person of found) {
    const key = person.name.toLowerCase();
    const known = people.get(key);
    const address =
      person.address !== null &&
      person.address.endsWith(`@${domain}`) &&
      !isSharedAddress(person.address)
        ? person.address
        : addressOf(person.name, addresses, names);
    people.set(key, {
      name: known?.name ?? person.name,
      title: known?.title ?? person.title,
      address: known?.address ?? address,
    });
    if (people.size >= CONTACT_PAGE_PEOPLE_MAX) break;
  }
  return { people: [...people.values()], addresses };
}
