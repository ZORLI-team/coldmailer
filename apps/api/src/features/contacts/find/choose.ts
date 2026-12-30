/**
 * Who contact finding picks at a company (AC-F039-1), from what its saved
 * pages show: the people whose titles match the persona (named titles
 * first, then listed seniority, each in page order), leaving out anyone the
 * company already has by name, and no more than the slots left under
 * MAX_CONTACTS_PER_COMPANY, counting the people it already has. The
 * domain's pattern is learned from every address the pages show beside a
 * name and the known addresses somebody saw (`seen.ts`).
 */
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { nameParts } from "./names.ts";
import { learnPattern, type LearnedPattern, type PatternExample } from "./patterns.ts";
import type { PagePerson, PageReading } from "./people.ts";
import { personaRank, type PersonaTargets } from "./titles.ts";

/** One saved page as read, with the address it was read at; null for what an agent's tool found (CR-250). */
export interface ReadPage {
  readonly url: string | null;
  readonly reading: PageReading;
  /** Whether an agent named its people: a page alone does not say that someone without a title is the one we look for (CR-255). */
  readonly named?: boolean;
}

/** A person the company already has. */
export interface KnownPerson {
  readonly name: string | null;
  readonly email: string | null;
}

/** A person found on a page, with the page they were found on. */
export interface FoundPerson extends PagePerson {
  readonly page: string | null;
  /** Whether an agent named them. */
  readonly named: boolean;
}

export function examplesOf(
  pages: readonly ReadPage[],
  known: readonly KnownPerson[],
): PatternExample[] {
  const examples: PatternExample[] = [];
  const add = (name: string | null, address: string | null) => {
    const parts = name === null ? null : nameParts(name);
    if (parts !== null && address !== null) examples.push({ name: parts, address });
  };
  for (const page of pages)
    for (const person of page.reading.people) add(person.name, person.address);
  for (const person of known) add(person.name, person.email);
  return examples;
}

export function learnedFor(
  domain: string,
  pages: readonly ReadPage[],
  known: readonly KnownPerson[],
): LearnedPattern | null {
  return learnPattern(examplesOf(pages, known), domain);
}

/** The names of the people an agent named, in lower case. */
const namedBy = (pages: readonly ReadPage[]): ReadonlySet<string> =>
  new Set(
    pages
      .filter((page) => page.named === true)
      .flatMap((page) => page.reading.people.map(({ name }) => name.toLowerCase())),
  );

/** The people the pages show who match the persona and are new to the company, best match first. */
export function matchingPeople(
  pages: readonly ReadPage[],
  known: readonly KnownPerson[],
  persona: PersonaTargets,
): FoundPerson[] {
  const knownNames = new Set(
    known.flatMap((person) => (person.name === null ? [] : [person.name.toLowerCase()])),
  );
  const named = namedBy(pages);
  const seen = new Set<string>();
  const ranked: { person: FoundPerson; rank: number; order: number }[] = [];
  for (const page of pages)
    for (const person of page.reading.people) {
      const key = person.name.toLowerCase();
      const untitled = persona.untitled === true && page.named === true;
      const rank = personaRank(person.title, { ...persona, untitled });
      if (rank === null || seen.has(key) || knownNames.has(key) || nameParts(person.name) === null)
        continue;
      seen.add(key);
      ranked.push({
        person: { ...person, page: page.url, named: named.has(key) },
        rank,
        order: ranked.length,
      });
    }
  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order).map((entry) => entry.person);
}

/** The people to add: those matching who `mayAdd` lets in, within the slots left. */
export function pickPeople(
  pages: readonly ReadPage[],
  known: readonly KnownPerson[],
  persona: PersonaTargets,
  mayAdd: (person: FoundPerson) => boolean = () => true,
): FoundPerson[] {
  const slots = Math.max(0, MAX_CONTACTS_PER_COMPANY - known.length);
  return matchingPeople(pages, known, persona).filter(mayAdd).slice(0, slots);
}

/** Where the pages show a person the company already has: their page, and their address if shown. */
export function onPages(
  pages: readonly ReadPage[],
  name: string,
): { readonly page: string | null; readonly address: string | null } | null {
  const key = name.toLowerCase();
  const shown = pages.flatMap(({ url, reading }) =>
    reading.people
      .filter((person) => person.name.toLowerCase() === key)
      .map((person) => ({ page: url, address: person.address })),
  );
  return shown.find((each) => each.address !== null) ?? shown[0] ?? null;
}
