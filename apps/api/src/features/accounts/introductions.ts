/**
 * Introductions by name only (CR-128): a reply from someone at the company
 * that names a colleague without an address ("talk to Raj, our CTO", "loop
 * in Ana Lee"). The name is matched against the company's contacts, case
 * folded: a full name against full names, a first name alone against first
 * names, and only when exactly one contact matches. A name no single
 * contact matches is kept in `account_introductions`; it is linked when a
 * contact with that name is there: when they write in or mail names them
 * (`link.ts`), when research finds them (`research.completed`) and when an
 * import adds them (`import/store.ts`).
 *
 * Reading names is deterministic and narrow on purpose: only after an
 * introducing phrase, one or two capitalised words, never a team, a day or
 * a pronoun. A name that is one of our own team's (CR-130, `teammates.ts`)
 * is never kept: they named us, not a colleague.
 */
import { INTRODUCTIONS_PER_MESSAGE_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import {
  accountIntroductions,
  accountRelationships,
  and,
  contacts,
  eq,
  inJsonList,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";

export interface Person {
  readonly id: string;
  readonly name: string | null;
  readonly firstName: string | null;
}

export interface NamedIntroduction {
  readonly name: string;
  readonly nameKey: string;
}

type PendingRow = Row<typeof accountIntroductions>;

const INTRODUCING =
  /\b(?:(?:talk|speak|chat)\s(?:to|with)|reach out to|get in touch with|put you in touch with|connect with|introduce you to|loop(?:ing)? in|contact)\s+/gi;
const WORD = String.raw`\p{Lu}[\p{Ll}'’-]*\p{Ll}`;
const NAME_AT_START = new RegExp(`^(${WORD})(?: (${WORD}))?`, "u");
// Capitalised words that follow those phrases but name no one.
const NOT_NAMES = new Set([
  "accounts",
  "billing",
  "customer",
  "engineering",
  "finance",
  "her",
  "him",
  "hr",
  "legal",
  "marketing",
  "me",
  "operations",
  "ops",
  "our",
  "procurement",
  "sales",
  "security",
  "support",
  "team",
  "the",
  "them",
  "us",
  "you",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

/** A name as it is matched: lower case, spaces folded. */
export function nameKeyOf(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** The colleagues a reply names after an introducing phrase, each once. */
export function namesIntroducedIn(text: string): NamedIntroduction[] {
  const found = new Map<string, NamedIntroduction>();
  for (const match of text.matchAll(INTRODUCING)) {
    const rest = text.slice(match.index + match[0].length);
    const [, first, last] = NAME_AT_START.exec(rest) ?? [];
    if (first === undefined || NOT_NAMES.has(first.toLowerCase())) continue;
    const name =
      last === undefined || NOT_NAMES.has(last.toLowerCase()) ? first : `${first} ${last}`;
    const nameKey = nameKeyOf(name);
    if (!found.has(nameKey)) found.set(nameKey, { name, nameKey });
  }
  return [...found.values()].slice(0, INTRODUCTIONS_PER_MESSAGE_MAX);
}

function firstNameOf(person: Person): string | null {
  const first = person.firstName ?? person.name?.trim().split(/\s+/)[0] ?? null;
  return first === null || first === "" ? null : nameKeyOf(first);
}

/**
 * The one contact a name stands for: a full name matches full names, a
 * first name alone matches first names; none, or more than one, is null.
 */
export function personNamed(nameKey: string, people: readonly Person[]): string | null {
  const matches = nameKey.includes(" ")
    ? people.filter((person) => person.name !== null && nameKeyOf(person.name) === nameKey)
    : people.filter((person) => firstNameOf(person) === nameKey);
  const ids = new Set(matches.map((person) => person.id));
  return ids.size === 1 ? ([...ids][0] ?? null) : null;
}

/**
 * Whether a name is someone on our own team (CR-130): a full name matches
 * a member's full name, a first name alone any member's first name,
 * ignoring case.
 */
export function namesTeammate(nameKey: string, team: readonly string[]): boolean {
  const keys = team.map(nameKeyOf).filter((key) => key !== "");
  return nameKey.includes(" ")
    ? keys.includes(nameKey)
    : keys.some((key) => key.split(" ")[0] === nameKey);
}

/** Where an introduction was read, which its relationship carries. */
export interface IntroductionSource {
  readonly companyId: string;
  readonly introducedBy: string;
  readonly threadId: string | null;
  readonly messageId: string | null;
  readonly mailboxId: string | null;
}

function relationship(repository: ScopedRepository, contactId: string, from: IntroductionSource) {
  return repository.insert(
    accountRelationships,
    {
      id: newId("rel"),
      companyId: from.companyId,
      kind: "introduced_by",
      contactId,
      relatedContactId: from.introducedBy,
      threadId: from.threadId,
      mailboxId: from.mailboxId,
      source: "extracted",
      changedBy: "system",
    },
    { ignoreConflicts: true },
  );
}

/**
 * The writes for the names a reply introduces: a relationship when one
 * contact matches, else kept, unless it names one of `team` (CR-130).
 */
export function introductionsByName(
  repository: ScopedRepository,
  names: readonly NamedIntroduction[],
  people: readonly Person[],
  from: IntroductionSource,
  team: readonly string[] = [],
): ScopedQuery<unknown>[] {
  return names.flatMap(({ name, nameKey }): ScopedQuery<unknown>[] => {
    const contactId = personNamed(nameKey, people);
    if (contactId === from.introducedBy) return [];
    if (contactId !== null) return [relationship(repository, contactId, from)];
    if (namesTeammate(nameKey, team)) return [];
    return [
      repository.insert(
        accountIntroductions,
        { ...from, name, nameKey },
        { ignoreConflicts: true },
      ),
    ];
  });
}

/** The writes that link kept introductions a contact now matches: the relationship, and the row goes. */
export function pendingLinks(
  repository: ScopedRepository,
  pending: readonly PendingRow[],
  people: readonly Person[],
): ScopedQuery<unknown>[] {
  return pending.flatMap((row) => {
    const contactId = personNamed(row.nameKey, people);
    if (contactId === null || contactId === row.introducedBy) return [];
    return [
      relationship(repository, contactId, row),
      repository.delete(
        accountIntroductions,
        and(
          eq(accountIntroductions.companyId, row.companyId),
          eq(accountIntroductions.nameKey, row.nameKey),
          eq(accountIntroductions.introducedBy, row.introducedBy),
        ),
      ),
    ];
  });
}

export interface IntroductionRequest {
  readonly companyId: string;
  /** The people the message brings, beside the company's stored contacts. */
  readonly people: readonly Person[];
  readonly named: readonly NamedIntroduction[];
  /** Who named them and where; null when the message introduces no one. */
  readonly from: IntroductionSource | null;
  /** Our own team's names (CR-130); read only when a name matches no contact. */
  readonly team?: () => Promise<readonly string[]>;
}

/** For one message at a company: kept introductions it now links, and the names it introduces. */
export async function introductionWrites(
  repository: ScopedRepository,
  request: IntroductionRequest,
): Promise<ScopedQuery<unknown>[]> {
  const named = request.from === null ? [] : request.named;
  const pending = await pendingOf(repository, [request.companyId]);
  if (pending.length === 0 && named.length === 0) return [];
  const stored = await repository.select(contacts, {
    where: eq(contacts.companyId, request.companyId),
  });
  const people = [...stored, ...request.people];
  const unmatched = named.some(({ nameKey }) => personNamed(nameKey, people) === null);
  const team = unmatched && request.team !== undefined ? await request.team() : [];
  return [
    ...pendingLinks(repository, pending, people),
    ...(request.from === null
      ? []
      : introductionsByName(repository, named, people, request.from, team)),
  ];
}

/** The introductions kept for the companies. */
export async function pendingOf(
  repository: ScopedRepository,
  companyIds: readonly string[],
): Promise<PendingRow[]> {
  if (companyIds.length === 0) return [];
  return await repository.select(accountIntroductions, {
    where: inJsonList(accountIntroductions.companyId, [...companyIds]),
  });
}

/**
 * The writes that link every kept introduction of the companies to the
 * contact it now names, among their stored contacts and `adding` (contacts
 * the same batch inserts).
 */
export async function linkPendingIntroductions(
  repository: ScopedRepository,
  companyIds: readonly string[],
  adding: readonly (Person & { readonly companyId: string })[] = [],
): Promise<ScopedQuery<unknown>[]> {
  const pending = await pendingOf(repository, [...new Set(companyIds)]);
  if (pending.length === 0) return [];
  const stored = await repository.select(contacts, {
    where: inJsonList(contacts.companyId, [...new Set(pending.map((row) => row.companyId))]),
  });
  const people = [...stored, ...adding];
  return [...new Set(pending.map((row) => row.companyId))].flatMap((companyId) =>
    pendingLinks(
      repository,
      pending.filter((row) => row.companyId === companyId),
      people.filter((person) => person.companyId === companyId),
    ),
  );
}
