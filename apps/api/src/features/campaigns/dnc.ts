/**
 * The do-not-contact domains (AC-F042-3): imported from a CSV (or a list
 * exported from a CRM, with source `crm`), added or removed one at a time.
 * A CSV's domain column is the one whose header names a domain, else a
 * website, else an email (never a LinkedIn or social profile, CR-220); a
 * file without such a header is read as one domain a line (its first line
 * included). Each value is a domain, a web address or an email address,
 * normalised as imports normalise domains; invalid values and domains
 * already listed are counted, not stored, and so are addresses at personal
 * mail providers, whose domain is everyone's (CR-220). At most
 * IMPORT_ROWS_MAX lines are read. Imports of companies skip these domains
 * (`doNotContactLists`), enrolment refuses them and the sequence engine
 * stops at them. One person's address goes on the account-wide suppression
 * list instead (`suppressPerson`), since a domain may be everyone's.
 */
import { isSharedSite, normalizeDomain, normalizeSite } from "@ce/adapters/addresses";
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  contactEmails,
  dncDomains,
  eq,
  type DoNotContactSource,
  type ScopedRepository,
} from "@ce/db";
import { slices } from "../import/chunks.ts";
import { parseCsv } from "../import/csv.ts";
import type { DoNotContactList } from "../import/dnc.ts";
import { IMPORT_ERRORS } from "../import/errors.ts";
import { PERSONAL_DOMAINS } from "../sequences/personal-domains.ts";
import type { CampaignContext } from "./definitions.ts";
import { dncAmong } from "./store.ts";

/** Which header holds the domains, the best first. */
const DOMAIN_HEADERS = Object.freeze([/domain/i, /website|url|site/i, /e-?mail/i]);
const PROFILE_HEADER = /linked-?in|facebook|twitter|instagram|social|profile/i;
/** Values each inserted row binds: the scope columns, the domain, its source and who added it. */
const VALUES_PER_ROW = 6;

export interface DncImportResult {
  readonly added: number;
  readonly alreadyListed: number;
  readonly invalid: number;
  /** Email addresses at personal mail providers: their domain is not listed. */
  readonly personal: number;
}

/** A domain from a domain, a web address or an email address; null when it is none. */
export function domainOf(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  // `youtube.com/@name` is one channel, not an address and not everyone there (CR-258).
  const site = normalizeSite(trimmed);
  if (site !== null && isSharedSite(site)) return site;
  return normalizeDomain(
    trimmed.includes("@") ? trimmed.slice(trimmed.lastIndexOf("@") + 1) : trimmed,
  );
}

/** The CSV's domain values, in file order. */
export function domainValues(csv: string): string[] {
  const table = parseCsv(csv);
  const column =
    DOMAIN_HEADERS.map((wanted) =>
      table.headers.findIndex((header) => wanted.test(header) && !PROFILE_HEADER.test(header)),
    ).find((at) => at >= 0) ?? -1;
  if (column >= 0) return table.rows.map((row) => row[column] ?? "");
  return [table.headers[0] ?? "", ...table.rows.map((row) => row[0] ?? "")];
}

export async function importDoNotContact(
  workspace: ScopedRepository,
  input: { csv: string; source: DoNotContactSource; userId: string },
): Promise<DncImportResult> {
  const values = domainValues(input.csv);
  if (values.length > IMPORT_ROWS_MAX + 1)
    throw new AppError(IMPORT_ERRORS.tooManyRows, { details: { max: IMPORT_ROWS_MAX } });
  const domains: string[] = [];
  let invalid = 0;
  let personal = 0;
  for (const value of values) {
    const domain = domainOf(value);
    if (domain === null) invalid += value.trim() === "" ? 0 : 1;
    else if (value.includes("@") && PERSONAL_DOMAINS.has(domain)) personal += 1;
    else if (!domains.includes(domain)) domains.push(domain);
  }
  const listed = new Set<string>();
  for (const slice of slices(domains))
    for (const domain of await dncAmong(workspace, slice)) listed.add(domain);
  const fresh = domains.filter((domain) => !listed.has(domain));
  const rows = fresh.map((domain) => ({ domain, source: input.source, addedBy: input.userId }));
  if (rows.length > 0) {
    const uow = workspace.unitOfWork();
    for (const slice of slices(rows, VALUES_PER_ROW))
      uow.add(workspace.insert(dncDomains, slice, { ignoreConflicts: true }));
    await uow.commit();
  }
  return {
    added: fresh.length,
    alreadyListed: domains.length - fresh.length,
    invalid,
    personal,
  };
}

export async function removeDoNotContact(
  workspace: ScopedRepository,
  domain: string,
): Promise<boolean> {
  const removed = await workspace.delete(dncDomains, eq(dncDomains.domain, domain));
  return removed.length > 0;
}

/**
 * Puts one person's address on the account-wide suppression list by hand
 * (CR-164), such as someone who asked by phone or in another inbox. Only its
 * hash is kept, their running sequences stop, and it cannot be undone.
 */
export async function suppressPerson(context: CampaignContext, email: string): Promise<void> {
  const { runtime, logger, member, correlationId } = context;
  const address = email.trim().toLowerCase();
  const [known] = await runtime.db.forWorkspace(member.workspaceId).select(contactEmails, {
    where: eq(contactEmails.address, address),
    limit: 1,
  });
  const { suppressAddress } = await import("../suppression/index.ts");
  await suppressAddress(
    { runtime, logger },
    {
      workspaceId: member.workspaceId,
      address,
      reason: "manual",
      contactId: (known?.contactId ?? null) as Id<"ct"> | null,
      unsubscribe: null,
      actor: member.userId,
      correlationId,
    },
  );
}

/** The list imports of companies ask (`doNotContactLists.define`). */
export const dncList: DoNotContactList = Object.freeze({
  name: "dnc_domains",
  async blocked(workspace: ScopedRepository, domains: readonly string[]) {
    const found = new Set<string>();
    for (const slice of slices(domains))
      for (const domain of await dncAmong(workspace, slice)) found.add(domain);
    return found;
  },
});
