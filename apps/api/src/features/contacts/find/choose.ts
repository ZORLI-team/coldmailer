/**
 * Who contact finding picks at a company (AC-F039-1), from what its saved
 * pages show: the people whose titles match the persona (named titles
 * first, then listed seniority, each in page order), leaving out anyone the
 * company already has by name, and no more than the slots left under
 * MAX_CONTACTS_PER_COMPANY, counting the people it already has. The
 * domain's pattern is learned from every address the pages show beside a
 * name and every known person's address.
 */
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { nameParts } from "./names.ts";
import { learnPattern, type LearnedPattern, type PatternExample } from "./patterns.ts";
import type { PagePerson, PageReading } from "./people.ts";
import { personaRank, type PersonaTargets } from "./titles.ts";

/** One saved page as read, with the address it was read at. */
export interface ReadPage {
  readonly url: string;
  readonly reading: PageReading;
}

/** A person the company already has. */
export interface KnownPerson {
  readonly name: string | null;
  readonly email: string | null;
}

/** A person found on a page, with the page they were found on. */
export interface FoundPerson extends PagePerson {
  readonly page: string;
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

/** The people to add: matching the persona, new to the company, within the slots left. */
export function pickPeople(
  pages: readonly ReadPage[],
  known: readonly KnownPerson[],
  persona: PersonaTargets,
): FoundPerson[] {
  const knownNames = new Set(
    known.flatMap((person) => (person.name === null ? [] : [person.name.toLowerCase()])),
  );
  const seen = new Set<string>();
  const ranked: { person: FoundPerson; rank: number; order: number }[] = [];
  for (const page of pages)
    for (const person of page.reading.people) {
      const key = person.name.toLowerCase();
      const rank = personaRank(person.title, persona);
      if (rank === null || seen.has(key) || knownNames.has(key) || nameParts(person.name) === null)
        continue;
      seen.add(key);
      ranked.push({ person: { ...person, page: page.url }, rank, order: ranked.length });
    }
  const slots = Math.max(0, MAX_CONTACTS_PER_COMPANY - known.length);
  return ranked
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, slots)
    .map((entry) => entry.person);
}
