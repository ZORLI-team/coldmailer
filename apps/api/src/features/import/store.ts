/**
 * Saves an import (AC-F036-1): its record, the new companies and the new
 * people, in one D1 batch, so an import lands whole or not at all; a large
 * one does so part by part (`background.ts`, CR-232). Inserts
 * are split so no statement binds more values than D1 allows. Two imports
 * adding the same domain at the same moment cannot both win: the unique
 * index refuses the second batch as a conflict, and nothing of it is kept.
 */
import { COMPANIES_PAGE_SIZE, IMPORT_SKIPS_KEPT } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id, IdFactory } from "@ce/core/ids";
import {
  companies,
  contacts,
  desc,
  eq,
  imports,
  type Database,
  type ImportSkip,
  type ImportSource,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { linkPendingIntroductions } from "../accounts/introductions.ts";
import { IMPORT_ERRORS } from "./errors.ts";
import { savedValueInserts, type SavedValues } from "./attribute-columns.ts";
import { slices } from "./chunks.ts";
import type { ImportPlan } from "./plan.ts";

export type ImportRow = Row<typeof imports>;
export const NEW_STATUS = "new";

export interface ImportRecord {
  readonly source: ImportSource;
  readonly fileName: string | null;
  readonly mapping: Record<string, string> | null;
  readonly rows: number;
  /** A member's agent gave the rows (CR-243). */
  readonly byAgent: boolean;
}

export interface SaveContext {
  readonly db: Database;
  readonly newId: IdFactory;
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
  readonly now: () => number;
}

/** `workspace_id`, `created_at` and `updated_at`, which the repository adds to each row. */
const SCOPE_VALUES = 3;
const valuesEach = (rows: readonly object[]) =>
  rows[0] === undefined ? 1 : Object.keys(rows[0]).length + SCOPE_VALUES;

/** One import of the workspace, or null. */
export async function findImport(
  db: Database,
  workspaceId: Id<"ws">,
  importId: string,
): Promise<ImportRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(imports, {
    where: eq(imports.id, importId),
    limit: 1,
  });
  return row ?? null;
}

export async function importOf(
  db: Database,
  workspaceId: Id<"ws">,
  importId: string,
): Promise<ImportRow> {
  const row = await findImport(db, workspaceId, importId);
  if (row === null) throw new AppError(IMPORT_ERRORS.importNotFound);
  return row;
}

/** The workspace's latest imports, newest first. */
export async function recentImports(db: Database, workspaceId: Id<"ws">): Promise<ImportRow[]> {
  return await db.forWorkspace(workspaceId).select(imports, {
    orderBy: [desc(imports.createdAt)],
    limit: COMPANIES_PAGE_SIZE,
  });
}

/** What a plan adds, as the queries of one batch, with how many rows of each. */
export async function additionsOf(
  context: Omit<SaveContext, "db" | "now"> & { readonly workspace: ScopedRepository },
  plan: ImportPlan,
  {
    importId,
    source,
    now,
  }: { readonly importId: Id<"cor">; readonly source: ImportSource; readonly now: number },
) {
  const { workspace, newId, userId } = context;
  const companyIds = new Map<string, Id<"co">>();
  const companyRows = plan.companies.map((company) => {
    const id = newId("co");
    companyIds.set(company.domain, id);
    return {
      id,
      name: company.name,
      domain: company.domain,
      employees: company.employees,
      industry: company.industry,
      location: company.location,
      status: NEW_STATUS,
      source,
      importId,
      addedBy: userId,
    };
  });
  const contactValues: { id: string; values: SavedValues | undefined }[] = [];
  const contactRows = plan.contacts.flatMap((contact) => {
    const companyId = contact.existingCompanyId ?? companyIds.get(contact.domain);
    if (companyId === undefined) return [];
    const id = newId("ct");
    contactValues.push({ id, values: contact.values });
    return [
      {
        id,
        companyId,
        email: contact.email,
        name: contact.name,
        firstName: contact.firstName,
        title: contact.title,
        timeZone: contact.timeZone,
        status: NEW_STATUS,
        importId,
        addedBy: userId,
      },
    ];
  });
  // People someone at a company named without an address may be among them (CR-128).
  const introductions = await linkPendingIntroductions(
    workspace,
    plan.contacts.flatMap((contact) =>
      contact.existingCompanyId === null ? [] : [contact.existingCompanyId],
    ),
    contactRows,
  );
  const setting = { userId, now };
  const companyValues = plan.companies.map(({ domain, values }) => ({
    id: companyIds.get(domain) ?? "",
    values,
  }));
  return {
    companies: companyRows.length,
    contacts: contactRows.length,
    queries: [
      ...slices(companyRows, valuesEach(companyRows)).map((slice) =>
        workspace.insert(companies, slice),
      ),
      ...slices(contactRows, valuesEach(contactRows)).map((slice) =>
        workspace.insert(contacts, slice),
      ),
      ...savedValueInserts(workspace, "company", companyValues, setting),
      ...savedValueInserts(workspace, "contact", contactValues, setting),
      ...introductions,
    ],
  };
}

/** The first of the skipped rows, and how many there are. */
export const skipsOf = (skipped: readonly ImportSkip[]) => ({
  skipped: skipped.slice(0, IMPORT_SKIPS_KEPT),
  skippedCount: skipped.length,
});

export async function saveImport(
  context: SaveContext,
  plan: ImportPlan,
  record: ImportRecord,
): Promise<ImportRow> {
  const { db, newId, workspaceId, userId } = context;
  const workspace = db.forWorkspace(workspaceId);
  const importId = newId("cor");
  const added = await additionsOf({ ...context, workspace }, plan, {
    importId,
    source: record.source,
    now: context.now(),
  });
  const results = await db.batch([
    workspace.insert(imports, {
      id: importId,
      source: record.source,
      fileName: record.fileName,
      mapping: record.mapping,
      rows: record.rows,
      byAgent: record.byAgent,
      companiesAdded: added.companies,
      contactsAdded: added.contacts,
      ...skipsOf(plan.skipped),
      importedBy: userId,
    }),
    ...added.queries,
  ]);
  const [saved] = results[0] as ImportRow[];
  return saved ?? (await importOf(db, workspaceId, importId));
}
