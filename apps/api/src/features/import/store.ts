/**
 * Saves an import (AC-F036-1): its record, the new companies and the new
 * people, in one D1 batch, so an import lands whole or not at all. Inserts
 * are split so no statement binds more values than D1 allows. Two imports
 * adding the same domain at the same moment cannot both win: the unique
 * index refuses the second batch as a conflict, and nothing of it is kept.
 */
import { COMPANIES_PAGE_SIZE } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id, IdFactory } from "@ce/core/ids";
import {
  companies,
  contacts,
  desc,
  eq,
  imports,
  type Database,
  type ImportSource,
  type Row,
} from "@ce/db";
import { linkPendingIntroductions } from "../accounts/introductions.ts";
import { IMPORT_ERRORS } from "./errors.ts";
import { slices } from "./chunks.ts";
import type { ImportPlan } from "./plan.ts";

export type ImportRow = Row<typeof imports>;
export const NEW_STATUS = "new";

export interface ImportRecord {
  readonly source: ImportSource;
  readonly fileName: string | null;
  readonly mapping: Record<string, string> | null;
  readonly rows: number;
}

export interface SaveContext {
  readonly db: Database;
  readonly newId: IdFactory;
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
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

async function importOf(db: Database, workspaceId: Id<"ws">, importId: string): Promise<ImportRow> {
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

export async function saveImport(
  context: SaveContext,
  plan: ImportPlan,
  record: ImportRecord,
): Promise<ImportRow> {
  const { db, newId, workspaceId, userId } = context;
  const workspace = db.forWorkspace(workspaceId);
  const importId = newId("cor");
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
      source: record.source,
      importId,
      addedBy: userId,
    };
  });
  const contactRows = plan.contacts.flatMap((contact) => {
    const companyId = contact.existingCompanyId ?? companyIds.get(contact.domain);
    if (companyId === undefined) return [];
    return [
      {
        id: newId("ct"),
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
  const insertImport = workspace.insert(imports, {
    id: importId,
    source: record.source,
    fileName: record.fileName,
    mapping: record.mapping,
    rows: record.rows,
    companiesAdded: companyRows.length,
    contactsAdded: contactRows.length,
    skipped: [...plan.skipped],
    importedBy: userId,
  });
  // People someone at a company named without an address may be among them (CR-128).
  const introductions = await linkPendingIntroductions(
    workspace,
    plan.contacts.flatMap((contact) =>
      contact.existingCompanyId === null ? [] : [contact.existingCompanyId],
    ),
    contactRows,
  );
  const results = await db.batch([
    insertImport,
    ...slices(companyRows, valuesEach(companyRows)).map((slice) =>
      workspace.insert(companies, slice),
    ),
    ...slices(contactRows, valuesEach(contactRows)).map((slice) =>
      workspace.insert(contacts, slice),
    ),
    ...introductions,
  ]);
  const [saved] = results[0] as ImportRow[];
  return saved ?? (await importOf(db, workspaceId, importId));
}
