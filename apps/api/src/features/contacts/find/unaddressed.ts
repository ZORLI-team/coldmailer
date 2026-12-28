/**
 * People a company's pages name without an address (CR-172): saved without
 * one, so that someone can add it, rather than dropped. Who qualifies:
 *
 * - they are on a page about the company's own people (about, team,
 *   contact), or on the home page with a title that names no other
 *   organisation: a customer quoted on a services or case study page does
 *   not work there;
 * - the company has nobody without a name whose address is made of theirs;
 * - no address made of their name at the domain is suppressed: someone who
 *   opted out, or whose data was deleted, does not come back by name.
 */
import { inJsonList, suppressions, type Database } from "@ce/db";
import { addressHashOf } from "../../suppression/index.ts";
import type { FoundPerson, KnownPerson } from "./choose.ts";
import { nameParts } from "./names.ts";
import { addressFor, EMAIL_PATTERNS } from "./patterns.ts";

const OWN_PAGES: ReadonlySet<string> = new Set(
  "about team people staff leadership management founders founder company contact story who crew partners directors".split(
    " ",
  ),
);
const NAMES_ANOTHER = /,|@|\bat\b/i;

function mayWorkThere(person: FoundPerson): boolean {
  if (person.page === null) return false;
  const words = new URL(person.page).pathname
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  if (words.some((word) => OWN_PAGES.has(word))) return true;
  return words.length === 0 && !NAMES_ANOTHER.test(person.title ?? "");
}

/** Every address a pattern makes of the name at `domain`. */
function addressesOf(name: string, domain: string): string[] {
  const parts = nameParts(name);
  if (parts === null) return [];
  return EMAIL_PATTERNS.flatMap((pattern) => addressFor(pattern, parts, domain) ?? []);
}

/** The names of those among `people` who may be saved without an address. */
export async function savedWithoutAddress(
  db: Database,
  domain: string,
  people: readonly FoundPerson[],
  known: readonly KnownPerson[],
): Promise<ReadonlySet<string>> {
  const nameless = new Set(
    known.flatMap((person) =>
      person.name === null && person.email !== null ? [person.email] : [],
    ),
  );
  const candidates = people
    .filter(mayWorkThere)
    .map((person) => ({ person, addresses: addressesOf(person.name, domain) }))
    .filter(({ addresses }) => !addresses.some((address) => nameless.has(address)));
  const hashes = new Map<string, string>();
  for (const { person, addresses } of candidates)
    for (const address of addresses) hashes.set(await addressHashOf(address), person.name);
  if (hashes.size === 0) return new Set();
  const rows = await db.forInstance().select(suppressions, {
    where: inJsonList(suppressions.addressHash, [...hashes.keys()]),
  });
  const optedOut = new Set(rows.map((row) => hashes.get(row.addressHash)));
  return new Set(candidates.map(({ person }) => person.name).filter((name) => !optedOut.has(name)));
}
