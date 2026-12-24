/**
 * The site signals a workspace defines for its own product (CR-180): shared
 * by its personas, each a name and the words or addresses to look for. A
 * change to what one looks for makes its next version, for which no company
 * is checked yet; a new name or leave to cite it changes no result. One a
 * persona in use has a rule on is not archived; an archived one keeps its
 * observations and is looked for no more.
 */
import { OWN_SIGNAL_TERMS_MAX, OWN_SIGNALS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import {
  isOwnSignalId,
  signalDomainOf,
  type OwnSignal,
  type OwnSignalTerms,
} from "@ce/core/site-signals";
import {
  and,
  asc,
  eq,
  inJsonList,
  isNull,
  ownSiteSignals,
  personas,
  personaVersions,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { OWN_SIGNAL_ERRORS } from "./errors.ts";

export type OwnSignalRow = Row<typeof ownSiteSignals>;

/** Who changes signals, in whose workspace, and the clock. */
export interface OwnSignalContext {
  readonly repository: ScopedRepository;
  readonly actor: string;
  readonly now: () => number;
}

export interface OwnSignalInput extends OwnSignalTerms {
  readonly name: string;
  readonly inFirstEmails: boolean;
}

export type OwnSignalChange = {
  readonly [Field in keyof OwnSignalInput]?: OwnSignalInput[Field] | undefined;
};

/** The signals in use, oldest first. */
export async function ownSignalsOf(repository: ScopedRepository): Promise<OwnSignalRow[]> {
  return await repository.select(ownSiteSignals, {
    where: isNull(ownSiteSignals.archivedAt),
    orderBy: [asc(ownSiteSignals.createdAt), asc(ownSiteSignals.id)],
  });
}

/** The signal with this id, in use; else 404 `site_signal.not_found`. */
export async function ownSignalOf(repository: ScopedRepository, id: string): Promise<OwnSignalRow> {
  const [row] = await repository.select(ownSiteSignals, {
    where: and(eq(ownSiteSignals.id, id), isNull(ownSiteSignals.archivedAt)),
    limit: 1,
  });
  if (row === undefined) throw new AppError(OWN_SIGNAL_ERRORS.notFound);
  return row;
}

/** Refuses codes that are an own signal's id but none in use here (422 `site_signal.unknown`). */
export async function assertOwnSignals(
  repository: ScopedRepository,
  codes: readonly string[],
): Promise<void> {
  const wanted = codes.filter(isOwnSignalId);
  if (wanted.length === 0) return;
  const known = new Set((await ownSignalsOf(repository)).map((row) => row.id));
  const unknown = wanted.filter((id) => !known.has(id));
  if (unknown.length > 0)
    throw new AppError(OWN_SIGNAL_ERRORS.unknown, { details: { signals: unknown } });
}

const nameKey = (name: string) => name.toLowerCase();

/** What to look for, each once and addresses as bare domains; else 422 `site_signal.invalid_terms`. */
export function checkedTerms(terms: OwnSignalTerms): { words: string[]; addresses: string[] } {
  const words = new Map(
    terms.words
      .map((word) => word.trim().replace(/\s+/g, " "))
      .map((word) => [nameKey(word), word]),
  );
  const addresses = new Set<string>();
  for (const typed of terms.addresses) {
    const domain = signalDomainOf(typed);
    if (domain === null)
      throw new AppError(OWN_SIGNAL_ERRORS.invalidTerms, { details: { address: typed } });
    addresses.add(domain);
  }
  const count = words.size + addresses.size;
  if (count === 0 || count > OWN_SIGNAL_TERMS_MAX)
    throw new AppError(OWN_SIGNAL_ERRORS.invalidTerms, { details: { count } });
  return { words: [...words.values()], addresses: [...addresses] };
}

function assertNameFree(rows: readonly OwnSignalRow[], name: string, except: string | null) {
  if (rows.some((row) => row.id !== except && nameKey(row.name) === nameKey(name)))
    throw new AppError(OWN_SIGNAL_ERRORS.nameTaken);
}

export async function createOwnSignal(
  { repository, actor }: OwnSignalContext,
  input: OwnSignalInput,
): Promise<OwnSignalRow> {
  const terms = checkedTerms(input);
  const existing = await ownSignalsOf(repository);
  if (existing.length >= OWN_SIGNALS_MAX) throw new AppError(OWN_SIGNAL_ERRORS.tooMany);
  assertNameFree(existing, input.name, null);
  const [row] = await repository.insert(ownSiteSignals, {
    id: newId("sgn"),
    name: input.name,
    ...terms,
    inFirstEmails: input.inFirstEmails,
    version: 1,
    archivedAt: null,
    changedBy: actor,
  });
  if (row === undefined) throw new AppError(OWN_SIGNAL_ERRORS.notFound);
  return row;
}

const sameTerms = (one: OwnSignalTerms, other: OwnSignalTerms) => {
  const key = ({ words, addresses }: OwnSignalTerms) =>
    JSON.stringify([words.map(nameKey).sort(), [...addresses].sort()]);
  return key(one) === key(other);
};

export async function updateOwnSignal(
  { repository, actor }: OwnSignalContext,
  id: string,
  change: OwnSignalChange,
): Promise<OwnSignalRow> {
  const existing = await ownSignalsOf(repository);
  const current = existing.find((row) => row.id === id);
  if (current === undefined) throw new AppError(OWN_SIGNAL_ERRORS.notFound);
  const terms = checkedTerms({
    words: change.words ?? current.words,
    addresses: change.addresses ?? current.addresses,
  });
  const name = change.name ?? current.name;
  assertNameFree(existing, name, id);
  const [row] = await repository.update(
    ownSiteSignals,
    {
      name,
      ...terms,
      inFirstEmails: change.inFirstEmails ?? current.inFirstEmails,
      version: sameTerms(terms, current) ? current.version : current.version + 1,
      changedBy: actor,
    },
    and(
      eq(ownSiteSignals.id, id),
      eq(ownSiteSignals.version, current.version),
      isNull(ownSiteSignals.archivedAt),
    ),
  );
  if (row === undefined) throw new AppError(OWN_SIGNAL_ERRORS.notFound);
  return row;
}

/** How many personas in use have a rule on the signal in their current version. */
async function personasUsing(repository: ScopedRepository, id: string): Promise<number> {
  const current = new Map(
    (await repository.select(personas, { where: isNull(personas.archivedAt) })).map((row) => [
      row.id,
      row.version,
    ]),
  );
  if (current.size === 0) return 0;
  const versions = await repository.select(personaVersions, {
    where: inJsonList(personaVersions.personaId, [...current.keys()]),
  });
  return versions.filter(({ personaId, version, siteSignals: rules }) => {
    if (rules === null || current.get(personaId) !== version) return false;
    return [...rules.required, ...rules.excluded, ...rules.boosted].includes(id);
  }).length;
}

export async function archiveOwnSignal(
  { repository, actor, now }: OwnSignalContext,
  id: string,
): Promise<OwnSignalRow> {
  await ownSignalOf(repository, id);
  const using = await personasUsing(repository, id);
  if (using > 0) throw new AppError(OWN_SIGNAL_ERRORS.inUse, { details: { personas: using } });
  const [row] = await repository.update(
    ownSiteSignals,
    { archivedAt: now(), changedBy: actor },
    eq(ownSiteSignals.id, id),
  );
  if (row === undefined) throw new AppError(OWN_SIGNAL_ERRORS.notFound);
  return row;
}

/** The signal as detection reads it. */
export function detectable(row: OwnSignalRow): OwnSignal {
  const { id, version, name, words, addresses, inFirstEmails } = row;
  return { id, version, name, words, addresses, inFirstEmails };
}
