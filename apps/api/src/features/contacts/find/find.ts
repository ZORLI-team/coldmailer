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
import { isSharedSite, normalizeAddress } from "@ce/adapters/addresses";
import type { Id } from "@ce/core/ids";
import {
  and,
  companies,
  eq,
  personaVersions,
  type Database,
  type PersonNotSaved,
  type ResearchPage,
} from "@ce/db";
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
import { personaRank, targetsOf, type PersonaTargets } from "./titles.ts";
import { fromAgents } from "./given.ts";
import { guessBounced, seenAddresses } from "./seen.ts";
import { savedWithoutAddress } from "./unaddressed.ts";

export {
  CONTACT_FINDING_ACTOR,
  type FindContext,
  type FindInput,
  type FindSummary,
} from "./save.ts";

const NONE: FindSummary = Object.freeze({ peopleAdded: 0, checked: 0, valid: 0, notSaved: [] });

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

/** People an agent named (CR-185), as if read on their pages; an address elsewhere, such as a freelancer's own, is kept as theirs (CR-257). */
function namedOn(named: readonly NamedPerson[]): ReadPage[] {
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
      // A channel or profile has no addresses of its own (CR-258).
      const theirs = isSharedSite(domain) || address?.endsWith(`@${domain}`) === true;
      const own = address !== null && theirs && !isSharedAddress(address);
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

const NO_ADDRESS: Found = Object.freeze({ address: null, source: "page", detail: null });

/** The new people to add, and those an agent named who are not. */
interface NewPeople {
  readonly targets: readonly Target[];
  readonly left: readonly PersonNotSaved[];
}

/** Why each person an agent named is not among those to add; nobody who opted out is listed. */
function leftOut(
  named: readonly { name: string; title: string | null; page: string | null }[],
  persona: PersonaTargets,
  skip: ReadonlySet<string>,
): PersonNotSaved[] {
  const listed = new Set(skip);
  return named.flatMap(({ name, title, page }) => {
    if (listed.has(nameKey(name))) return [];
    listed.add(nameKey(name));
    const reason =
      nameParts(name) === null
        ? "no_name"
        : personaRank(title, persona) === null
          ? "other_role"
          : "company_full";
    return [{ name, title, page, reason }];
  });
}

/**
 * The new people to add: with an address, or without one when they may be
 * saved so (CR-172). Those with an address at the company, or seen at work
 * there, come first; others an agent named take the places left (CR-257).
 */
async function newTargets(
  db: Database,
  domain: string,
  read: readonly ReadPage[],
  known: readonly ContactRow[],
  sources: Sources,
  persona: PersonaTargets,
): Promise<NewPeople> {
  // Their page may name them twice: read by us without an address, and by the agent with one.
  const given = (person: FoundPerson) =>
    addressOf(
      { ...person, address: person.address ?? onPages(read, person.name)?.address ?? null },
      domain,
      sources,
    );
  const without = await savedWithoutAddress(
    db,
    domain,
    matchingPeople(read, known, persona).filter((person) => given(person) === null),
    known,
  );
  const elsewhere = (found: Found | null) =>
    found !== null && !(found.address ?? "").endsWith(`@${domain}`);
  const sure = pickPeople(read, known, persona, (person) => {
    const found = given(person);
    return (found !== null && !elsewhere(found)) || without.atWork.has(person.name);
  });
  const others = pickPeople(
    read,
    [...known, ...sure.map(({ name, title }) => ({ name, title, email: null }))],
    persona,
    (person) => given(person) !== null || without.named.has(person.name),
  );
  const added = [...sure, ...others];
  const skip = new Set(
    [
      ...known.flatMap(({ name }) => name ?? []),
      ...added.map(({ name }) => name),
      ...without.optedOut,
    ].map(nameKey),
  );
  return {
    targets: added.map((person) => ({
      contactId: null,
      name: person.name,
      title: person.title,
      foundOn: person.page,
      ...(given(person) ?? NO_ADDRESS),
    })),
    left: leftOut(
      read.flatMap(({ url, reading, named }) =>
        named === true ? reading.people.map((person) => ({ ...person, page: url })) : [],
      ),
      persona,
      skip,
    ),
  };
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
  const read = [...(await savedPages(context.pages, pages, domain)), ...namedOn(named)];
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
  const added = await newTargets(runtime.db, domain, withTools, known, sources, targetsOf(version));
  const targets = [...added.targets, ...knownTargets(domain, withTools, known, sources)];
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
  const { inUse, ...summary } = await save(context, input, {
    known,
    rows,
    learned,
    targets,
    shared,
    recheck,
    deps,
  });
  const taken = inUse.map(({ name, title, foundOn }) => ({
    ...{ name, title, page: foundOn },
    reason: "address_in_use" as const,
  }));
  return { ...summary, notSaved: [...added.left, ...taken] };
}
