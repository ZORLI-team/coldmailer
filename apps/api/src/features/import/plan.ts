/**
 * Compares an import's candidates with the workspace and the account-wide
 * lists (AC-F036-1, AC-F036-2): a company whose domain the workspace has
 * already joins the existing one (only its new people are added); a person
 * whose address the workspace has already is skipped; addresses on the
 * suppression list (CR-048: what `isSuppressed` finds, asked for the whole
 * file at once) and companies on a do-not-contact list are dropped.
 */
import type { Id } from "@ce/core/ids";
import {
  and,
  companies,
  contacts,
  isNull,
  suppressions,
  type Database,
  type ImportSkip,
  inJsonList,
} from "@ce/db";
import { addressHashOf } from "../suppression/index.ts";
import { slices } from "./chunks.ts";
import { doNotContactLists, type DoNotContactLists } from "./dnc.ts";
import { skip, type Candidates, type CompanyCandidate, type ContactCandidate } from "./rows.ts";

export interface ImportPlan {
  /** Companies to add. */
  readonly companies: readonly CompanyCandidate[];
  /** People to add, each with the company they join: an existing id, or the domain of one added. */
  readonly contacts: readonly (ContactCandidate & {
    readonly existingCompanyId: Id<"co"> | null;
  })[];
  readonly skipped: readonly ImportSkip[];
}

async function existingDomains(db: Database, workspaceId: Id<"ws">, domains: readonly string[]) {
  const found = new Map<string, Id<"co">>();
  const archived = new Set<string>();
  const workspace = db.forWorkspace(workspaceId);
  for (const slice of slices(domains)) {
    const rows = await workspace.select(companies, {
      where: inJsonList(companies.domain, slice),
      limit: slice.length,
    });
    for (const row of rows) {
      found.set(row.domain, row.id as Id<"co">);
      if (row.archivedAt !== null) archived.add(row.domain);
    }
  }
  return { found, archived };
}

/**
 * The people already at these companies with no address, by company and
 * name lower case: importing the same name-only person again adds nobody (CR-139).
 */
async function existingNames(db: Database, workspaceId: Id<"ws">, companyIds: readonly string[]) {
  const found = new Set<string>();
  const workspace = db.forWorkspace(workspaceId);
  for (const slice of slices([...new Set(companyIds)])) {
    const rows = await workspace.select(contacts, {
      where: and(inJsonList(contacts.companyId, slice), isNull(contacts.email)),
    });
    for (const row of rows) if (row.name !== null) found.add(nameKey(row.companyId, row.name));
  }
  return found;
}

const nameKey = (companyId: string, name: string) => `${companyId}:${name.trim().toLowerCase()}`;

async function existingEmails(db: Database, workspaceId: Id<"ws">, emails: readonly string[]) {
  const found = new Set<string>();
  const workspace = db.forWorkspace(workspaceId);
  for (const slice of slices(emails)) {
    const rows = await workspace.select(contacts, {
      where: inJsonList(contacts.email, slice),
      limit: slice.length,
    });
    for (const row of rows) if (row.email !== null) found.add(row.email);
  }
  return found;
}

/** Which of these addresses the account-wide suppression list holds, in any workspace. */
export async function suppressedAmong(
  db: Database,
  emails: readonly string[],
): Promise<ReadonlySet<string>> {
  const byHash = new Map<string, string>();
  for (const email of emails) byHash.set(await addressHashOf(email), email);
  const found = new Set<string>();
  for (const slice of slices([...byHash.keys()])) {
    const rows = await db.forInstance().select(suppressions, {
      where: inJsonList(suppressions.addressHash, slice),
      limit: slice.length,
    });
    for (const row of rows) {
      const email = byHash.get(row.addressHash);
      if (email !== undefined) found.add(email);
    }
  }
  return found;
}

export async function planImport(
  db: Database,
  workspaceId: Id<"ws">,
  candidates: Candidates,
  lists: DoNotContactLists = doNotContactLists,
): Promise<ImportPlan> {
  const domains = candidates.companies.map((company) => company.domain);
  const emails = candidates.contacts.flatMap((contact) =>
    contact.email === null ? [] : [contact.email],
  );
  const [{ found: known, archived }, blocked, knownEmails, suppressed] = await Promise.all([
    existingDomains(db, workspaceId, domains),
    lists.blocked(db.forWorkspace(workspaceId), domains),
    existingEmails(db, workspaceId, emails),
    suppressedAmong(db, emails),
  ]);
  const skipped: ImportSkip[] = [...candidates.skipped];
  const blockedRows = new Set<number>();
  const added: CompanyCandidate[] = [];
  const knownNames = await existingNames(db, workspaceId, [...known.values()]);
  for (const company of candidates.companies) {
    if (blocked.has(company.domain)) {
      blockedRows.add(company.row);
      skipped.push(skip(company.row, "company", "do_not_contact"));
    } else if (archived.has(company.domain)) {
      // An archived company takes no one in, where nobody would see them (CR-139).
      blockedRows.add(company.row);
      skipped.push(skip(company.row, "company", "company_archived"));
    } else if (!known.has(company.domain)) added.push(company);
  }
  const people: ImportPlan["contacts"][number][] = [];
  for (const contact of candidates.contacts) {
    const existing = known.get(contact.domain) ?? null;
    if (blocked.has(contact.domain) || archived.has(contact.domain)) {
      if (!blockedRows.has(contact.row))
        skipped.push(
          skip(
            contact.row,
            "company",
            blocked.has(contact.domain) ? "do_not_contact" : "company_archived",
          ),
        );
    } else if (
      contact.email === null &&
      existing !== null &&
      contact.name !== null &&
      knownNames.has(nameKey(existing, contact.name))
    )
      skipped.push(skip(contact.row, "contact", "already_in_workspace"));
    else if (contact.email !== null && suppressed.has(contact.email))
      skipped.push(skip(contact.row, "contact", "suppressed"));
    else if (contact.email !== null && knownEmails.has(contact.email))
      skipped.push(skip(contact.row, "contact", "already_in_workspace"));
    else people.push({ ...contact, existingCompanyId: existing });
  }
  const rowsWithPerson = new Set([
    ...candidates.contacts.map((contact) => contact.row),
    ...candidates.skipped.filter((entry) => entry.part === "contact").map((entry) => entry.row),
  ]);
  for (const company of candidates.companies)
    if (
      known.has(company.domain) &&
      !archived.has(company.domain) &&
      !rowsWithPerson.has(company.row)
    )
      skipped.push(skip(company.row, "company", "already_in_workspace"));
  skipped.sort((a, b) => a.row - b.row);
  return { companies: added, contacts: people, skipped };
}
