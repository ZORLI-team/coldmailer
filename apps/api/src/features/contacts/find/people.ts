/**
 * People on one saved page of a company (AC-F039-1), read without a model:
 *
 * 1. schema.org `Person` entries in the page's JSON-LD (name, job title,
 *    email);
 * 2. team cards: a line that reads as a name followed by a line that reads
 *    as a job title, or both on one line ("Priya Shah, Head of Finance"),
 *    or the title first ("Founder: Priya Shah", or a title line above each
 *    name, CR-249);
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
import { visibleText } from "../../offers/page/text.ts";
import { nameParts, PARTICLES } from "./names.ts";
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
const MOST_WORDS_ABOVE_NAME = 6;
/** One title above one name may be a menu item above the company's own name. */
const LINES_OF_TWO = 4;
const LONGEST_NAME = 60;
/** Words that start headings, not names ("Our Team", "Meet Priya"). */
const NOT_NAMES: ReadonlySet<string> = new Set(
  "about our the meet team contact us we join careers services work news blog home people leadership who what how".split(
    " ",
  ),
);
const TITLE_FIRST = /^([^:]+):\s+(.+)$/;
const SEPARATOR = /\s+[,|–—-]\s+|,\s+/;
const ADDRESS = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const MOST_JSON_DEPTH = 6;

const cut = (text: string) =>
  text.replace(/\s+/g, " ").trim().slice(0, IMPORT_FIELD_MAX_CHARACTERS);

/** True when `line` reads as a person's name: two to four capitalised words, small ones such as "van" between them aside, no title words. */
export function isName(line: string): boolean {
  const text = line.trim();
  if (text === "" || text.length > LONGEST_NAME || isTitle(text)) return false;
  const written = text.split(/\s+/);
  const parts = written.filter(
    (word, at) => at === 0 || at === written.length - 1 || !PARTICLES.has(word),
  );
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

/** A title standing alone, not a sentence that mentions one ("Speak with a manager today."). */
const isShortTitle = (line: string) =>
  isTitle(line) &&
  /^\p{Lu}/u.test(line) &&
  !/[.!?]$/.test(line) &&
  line.split(/\s+/).length <= MOST_WORDS_ABOVE_NAME;

/**
 * How many lines from `at` are title above name, title above name: 0 unless
 * they start with a title, take turns and end with a name. Read the other
 * way round, each name would get the next person's title (CR-249).
 */
function titleFirstLines(lines: readonly string[], at: number): number {
  let end = at;
  const fits = (line: string) => ((end - at) % 2 === 0 ? isShortTitle(line) : isName(line));
  const last = Math.min(lines.length, at + 2 * CONTACT_PAGE_PEOPLE_MAX);
  while (end < last && fits(lines[end] ?? "")) end += 1;
  return (end - at) % 2 === 0 && end - at >= LINES_OF_TWO ? end - at : 0;
}

function peopleInLines(lines: readonly string[]): PagePerson[] {
  const people: PagePerson[] = [];
  for (let at = 0; at < lines.length && people.length < CONTACT_PAGE_PEOPLE_MAX; at += 1) {
    const line = lines[at] ?? "";
    const titled = TITLE_FIRST.exec(line);
    if (titled !== null && isShortTitle(titled[1] ?? "") && isName(titled[2] ?? "")) {
      people.push({ name: cut(titled[2] ?? ""), title: cut(titled[1] ?? ""), address: null });
      continue;
    }
    const titleFirst = titleFirstLines(lines, at);
    if (titleFirst > 0) {
      for (let pair = at; pair < at + titleFirst; pair += 2)
        people.push({
          name: cut(lines[pair + 1] ?? ""),
          title: cut(lines[pair] ?? ""),
          address: null,
        });
      at += titleFirst - 1;
      continue;
    }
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

/** Where a card starts or ends a line of its own, beside those `visibleText` knows. */
const BLOCK_STARTS =
  /<(?=(?:p|div|li|ul|ol|h[1-6]|table|tr|td|th|dl|dt|dd|figure|figcaption|section|article|header|footer|nav|main|aside)\b)/gi;
const BLOCK_ENDS = /<\/(?:td|th|dt|dd|figure|figcaption|header|footer|nav|main|aside)\s*>/gi;
/** Two parts side by side, such as `<strong>Priya Shah</strong> <span>Founder</span>`; not links, which menus are made of. */
const PARTS = /(<\/(?:span|strong|b|em|i|small)\s*>)\s*(?=<(?:span|strong|b|em|i|small)\b)/gi;

const linesOf = (html: string) =>
  visibleText(html.replace(BLOCK_STARTS, "<br><").replace(BLOCK_ENDS, "<br>"))
    .split("\n")
    .map((line) => line.trim());

/**
 * Team cards in the page's visible text: a name line and a title line, in
 * either order, or both on one line. Read first by its blocks, then with
 * parts side by side as lines of their own, for the people only that shows
 * (CR-249).
 */
export function cardPeople(html: string): PagePerson[] {
  const people = peopleInLines(linesOf(html));
  const known = new Set(people.map(({ name }) => name.toLowerCase()));
  const beside = peopleInLines(linesOf(html.replace(PARTS, "$1<br>")));
  return [...people, ...beside.filter(({ name }) => !known.has(name.toLowerCase()))];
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
