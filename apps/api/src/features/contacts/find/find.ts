/**
 * Contact finding for one company (F-039), as a step of its research run
 * (`find contacts` in `workflows/research/steps.ts`, before `save`):
 *
 * 1. the people on the company's saved pages (the R2 copies research
 *    stored), matching the persona, within MAX_CONTACTS_PER_COMPANY
 *    (AC-F039-1);
 * 2. an address for each new person, and for each person the company has
 *    without one: the one their page shows, else the one the domain's
 *    learned pattern makes (AC-F039-1, AC-F039-2); one without either is
 *    saved without an address, for someone to add it (CR-172). An address
 *    a tool of the agent's own gave comes before a pattern's, and is the
 *    agent's word (`agent`) until a person confirms it (CR-250);
 * 3. the checks for those addresses, for the company's known addresses
 *    never checked, and for any whose checks are older than
 *    REVERIFY_EMAIL_AFTER_DAYS (AC-F039-2, AC-F039-4);
 * 4. the new people, the addresses they get (not an invalid one, nor one
 *    another person has) and every check's row, in one batch.
 *
 * A step run again finds the same people by name and rewrites the same
 * rows, so it adds no one twice.
 */
import { normalizeAddress } from "@ce/adapters/addresses";
import type { Id } from "@ce/core/ids";
import { and, companies, eq, personaVersions, type Database, type ResearchPage } from "@ce/db";
import { memoizedMx } from "../checks/mx.ts";
import type { NamedPerson, ToolPerson } from "../../tasks/research/people.ts";
import { emailsOfCompany, isStale, peopleOfCompany, type ContactRow } from "../store.ts";
import {
  learnedFor,
  matchingPeople,
  onPages,
  pickPeople,
  type FoundPerson,
  type ReadPage,
} from "./choose.ts";
import { hasParticle, nameParts } from "./names.ts";
import { addressFor, type LearnedPattern } from "./patterns.ts";
import { patternCheck, type CheckDeps } from "../checks/run.ts";
import { readPage } from "./people.ts";
import { save, type FindContext, type FindInput, type FindSummary, type Target } from "./save.ts";
import { isSharedAddress, sharedAddressAmong } from "./shared.ts";
import type { PersonaTargets } from "./titles.ts";
import { fromAgents } from "./given.ts";
import { guessBounced, seenAddresses } from "./seen.ts";
import { savedWithoutAddress } from "./unaddressed.ts";

export {
  CONTACT_FINDING_ACTOR,
  type FindContext,
  type FindInput,
  type FindSummary,
} from "./save.ts";

const NONE: FindSummary = Object.freeze({ peopleAdded: 0, checked: 0, valid: 0 });

async function savedPages(
  cache: FindContext["pages"],
  pages: readonly ResearchPage[],
  domain: string,
) {
  const read: ReadPage[] = [];
  for (const page of pages) {
    if (page.outcome !== "read") continue;
    const stored = await cache.stored(page.address);
    if (stored !== null) read.push({ url: stored.url, reading: readPage(stored.html, domain) });
  }
  return read;
}

/** People an agent named (CR-185), as if read on their pages; only addresses at the company count. */
function namedOn(named: readonly NamedPerson[], domain: string): ReadPage[] {
  return named.flatMap(({ name, title, page, address }) => {
    if (page === null) return [];
    const own = address === null ? null : normalizeAddress(address);
    const theirs = own !== null && own.endsWith(`@${domain}`) && !isSharedAddress(own) ? own : null;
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

const NOBODY: AgentPeople = Object.freeze({ named: [], fromTools: [] });

/** Where an address may come from beside a page. */
interface Sources {
  readonly tools: ReadonlyMap<string, ToolPerson>;
  readonly learned: LearnedPattern | null;
}

const nameKey = (name: string) => name.toLowerCase();

/** People tools found, as one more page after those read; their addresses are not seen on it, so no pattern is learned from them. */
function toolPage(people: readonly ToolPerson[]): ReadPage[] {
  if (people.length === 0) return [];
  const shown = people.map(({ name, title }) => ({ name, title, address: null }));
  return [{ url: null, reading: { people: shown, addresses: [] }, named: true }];
}

/** Those whose address is their own and at the company, by name. */
function toolsOf(people: readonly ToolPerson[], domain: string): ReadonlyMap<string, ToolPerson> {
  return new Map(
    people.flatMap((person): [string, ToolPerson][] => {
      const address = normalizeAddress(person.address);
      const own = address?.endsWith(`@${domain}`) === true && !isSharedAddress(address);
      return own ? [[nameKey(person.name), { ...person, address }]] : [];
    }),
  );
}

type Found = Pick<Target, "address" | "source" | "detail">;

function addressOf(
  person: { name: string; address: string | null; page: string | null },
  domain: string,
  { tools, learned }: Sources,
): Found | null {
  if (person.address !== null)
    return { address: person.address, source: "page", detail: person.page };
  const given = tools.get(nameKey(person.name));
  if (given !== undefined) return { address: given.address, source: "agent", detail: given.tool };
  const parts = nameParts(person.name);
  // Whether "van" is part of the address is a guess on a guess: someone adds it (CR-249).
  if (parts === null || hasParticle(person.name)) return null;
  const made = learned === null ? null : addressFor(learned.pattern, parts, domain);
  if (made === null || learned === null) return null;
  return { address: made, source: "pattern", detail: learned.pattern };
}

const NO_ADDRESS: Found = Object.freeze({ address: null, source: "page", detail: null });

/** The new people to add: with an address, or without one when they may be saved so (CR-172). */
async function newTargets(
  db: Database,
  domain: string,
  read: readonly ReadPage[],
  known: readonly ContactRow[],
  sources: Sources,
  persona: PersonaTargets,
): Promise<Target[]> {
  const given = (person: FoundPerson) => addressOf(person, domain, sources);
  const without = await savedWithoutAddress(
    db,
    domain,
    matchingPeople(read, known, persona).filter((person) => given(person) === null),
    known,
  );
  return pickPeople(
    read,
    known,
    persona,
    (person) => given(person) !== null || without.has(person.name),
  ).map((person) => ({
    contactId: null,
    name: person.name,
    title: person.title,
    foundOn: person.page,
    ...(given(person) ?? NO_ADDRESS),
  }));
}

/** The known people without an address, with one when a page or the pattern now gives it. */
function knownTargets(
  domain: string,
  read: readonly ReadPage[],
  known: readonly ContactRow[],
  sources: Sources,
): Target[] {
  return known.flatMap((person) => {
    if (person.email !== null || person.name === null) return [];
    const shown = onPages(read, person.name);
    const seen = { name: person.name, address: shown?.address ?? null, page: shown?.page ?? null };
    return [
      {
        contactId: person.id as Id<"ct">,
        name: person.name,
        title: person.title,
        foundOn: shown?.page ?? person.foundOn,
        ...(addressOf(seen, domain, sources) ?? NO_ADDRESS),
      },
    ];
  });
}

export async function findContacts(
  context: FindContext,
  input: FindInput,
  pages: readonly ResearchPage[],
  { named, fromTools }: AgentPeople = NOBODY,
): Promise<FindSummary> {
  const { runtime } = context;
  const workspace = runtime.db.forWorkspace(input.workspaceId);
  const [company] = await workspace.select(companies, {
    where: eq(companies.id, input.companyId),
    limit: 1,
  });
  const [version] = await workspace.select(personaVersions, {
    where: and(
      eq(personaVersions.personaId, input.personaId),
      eq(personaVersions.version, input.personaVersion),
    ),
    limit: 1,
  });
  if (company === undefined || version === undefined) return NONE;
  const { domain } = company;
  const known = await peopleOfCompany(workspace, input.companyId);
  const rows = new Map(
    (await emailsOfCompany(workspace, input.companyId)).map((row) => [row.address, row]),
  );
  const read = [...(await savedPages(context.pages, pages, domain)), ...namedOn(named, domain)];
  const tools = toolsOf(fromTools, domain);
  const withTools = [...read, ...toolPage([...tools.values()])];
  const agents = await fromAgents(workspace, known);
  const pattern = learnedFor(domain, read, seenAddresses(known, rows, agents));
  // A guess that bounced says the pattern does not hold for everyone here.
  const learned =
    pattern?.confident === true && (await guessBounced(runtime.db, rows.values()))
      ? { ...pattern, confident: false }
      : pattern;
  const sources = { tools, learned };
  const targets = [
    ...(await newTargets(runtime.db, domain, withTools, known, sources, {
      titles: version.titles.values,
      seniority: version.seniority.values,
      untitled: version.untitled ?? false,
    })),
    ...knownTargets(domain, withTools, known, sources),
  ];
  const shared = sharedAddressAmong(read.flatMap((page) => page.reading.addresses));
  // Known addresses never checked, or checked too long ago, are checked again with their source.
  const now = runtime.now();
  const recheck = known.flatMap((person) => {
    if (person.email === null) return [];
    const row = rows.get(person.email);
    // A guess is judged again as soon as more, or less, speaks for its pattern (CR-249).
    const judgedAnew =
      row?.source === "pattern" &&
      row.checks.pattern !== patternCheck(learned, person.name, person.email);
    if (row !== undefined && !isStale(row, now) && !judgedAnew) return [];
    const given = agents.has(person.importId) ? ("agent" as const) : ("import" as const);
    return [{ person, source: row?.source ?? given, detail: row?.sourceDetail ?? null }];
  });
  const deps: CheckDeps = { mx: memoizedMx(context.resolver) };
  return await save(context, input, { known, rows, learned, targets, shared, recheck, deps });
}
