/**
 * The people an agent named or a tool of its own found (CR-185, CR-250), read
 * beside the company's pages, and where each person's address comes from: a
 * page, a tool, the agent's word, or the pattern of the domain.
 */
import { isSharedSite, normalizeAddress } from "@ce/adapters/addresses";
import type { NamedPerson, ToolPerson } from "../../tasks/research/people.ts";
import type { ReadPage } from "./choose.ts";
import { hasParticle, nameParts } from "./names.ts";
import { addressFor, type LearnedPattern } from "./patterns.ts";
import type { Target } from "./save.ts";
import { isSharedAddress } from "./shared.ts";

/** People an agent named (CR-185), as if read on their pages; an address elsewhere, such as a freelancer's own, is kept as theirs (CR-257). */
export function namedOn(named: readonly NamedPerson[]): ReadPage[] {
  return named.flatMap(({ name, title, page, address }) => {
    if (page === null) return [];
    const own = address === null ? null : normalizeAddress(address);
    const theirs = own !== null && !isSharedAddress(own) ? own : null;
    const reading = { people: [{ name, title, address: theirs }], addresses: [] };
    return [{ url: page, reading, named: true }];
  });
}

/** The people an agent's answers name. */
export interface AgentPeople {
  /** Each found on the page given for them (CR-185). */
  readonly named: readonly NamedPerson[];
  /** Each found by a tool of the agent's own, seen by nobody else (CR-250). */
  readonly fromTools: readonly ToolPerson[];
}

export const NOBODY: AgentPeople = Object.freeze({ named: [], fromTools: [] });

/** Where an address may come from beside a page. */
export interface Sources {
  readonly tools: ReadonlyMap<string, ToolPerson>;
  readonly learned: LearnedPattern | null;
}

export const nameKey = (name: string) => name.toLowerCase();

/** People tools found, as one more page after those read; their addresses are not seen on it, so no pattern is learned from them. */
export function toolPage(people: readonly ToolPerson[]): ReadPage[] {
  if (people.length === 0) return [];
  const shown = people.map(({ name, title }) => ({ name, title, address: null }));
  return [{ url: null, reading: { people: shown, addresses: [] }, named: true }];
}

/** Those whose address is their own and at the company, by name. */
export function toolsOf(
  people: readonly ToolPerson[],
  domain: string,
): ReadonlyMap<string, ToolPerson> {
  return new Map(
    people.flatMap((person): [string, ToolPerson][] => {
      const address = normalizeAddress(person.address);
      // A channel or profile has no addresses of its own (CR-258).
      const theirs = isSharedSite(domain) || address?.endsWith(`@${domain}`) === true;
      const own = address !== null && theirs && !isSharedAddress(address);
      return own ? [[nameKey(person.name), { ...person, address }]] : [];
    }),
  );
}

export type Found = Pick<Target, "address" | "source" | "detail">;

export function addressOf(
  person: { name: string; address: string | null; page: string | null },
  domain: string,
  { tools, learned }: Sources,
): Found | null {
  if (person.address?.endsWith(`@${domain}`) === true)
    return { address: person.address, source: "page", detail: person.page };
  const given = tools.get(nameKey(person.name));
  if (given !== undefined) return { address: given.address, source: "agent", detail: given.tool };
  // On the page, but not the company's: theirs on the agent's word until a person confirms it (CR-257).
  if (person.address !== null) return { address: person.address, source: "agent", detail: null };
  const parts = nameParts(person.name);
  // Whether "van" is part of the address is a guess on a guess: someone adds it (CR-249).
  if (parts === null || hasParticle(person.name)) return null;
  const made = learned === null ? null : addressFor(learned.pattern, parts, domain);
  if (made === null || learned === null) return null;
  return { address: made, source: "pattern", detail: learned.pattern };
}

export const NO_ADDRESS: Found = Object.freeze({ address: null, source: "page", detail: null });
