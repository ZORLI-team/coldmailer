/**
 * The two steps of an import (AC-F036-1, AC-F036-2): the preview reads the
 * file or list, guesses the column mapping (or checks the one given) and
 * says what would be added and what skipped, with reasons, saving nothing;
 * the import does the same and saves it, in the background when it has
 * more than IMPORT_ROWS_MAX rows (CR-232). A preview of a file with no domain
 * or email column reports every row without a domain, so the person can
 * pick the column; the import refuses it. CSV columns beyond
 * IMPORT_COLUMNS_MAX are refused.
 */
import { IMPORT_COLUMNS_MAX, IMPORT_ROWS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id, IdFactory } from "@ce/core/ids";
import type { Database, ImportSkip } from "@ce/db";
import {
  attributesByHeader,
  checkAttributes,
  guessAttributes,
  importableAttributes,
  type AttributeColumn,
  type AttributeMapping,
} from "./attribute-columns.ts";
import { parseCsv, type CsvTable } from "./csv.ts";
import { IMPORT_ERRORS } from "./errors.ts";
import { checkMapping, guessMapping, mappingByHeader, type ColumnMapping } from "./fields.ts";
import { planImport, type ImportPlan } from "./plan.ts";
import {
  candidatesOfCsv,
  candidatesOfDomains,
  candidatesOfFound,
  type Candidates,
  type FoundCompany,
} from "./rows.ts";
import { startLargeImport, type LargeImportContext } from "./background.ts";
import { saveImport, skipsOf, type ImportRecord, type ImportRow } from "./store.ts";

export type ImportInput =
  | {
      readonly source: "csv";
      readonly csv: string;
      readonly fileName: string | null;
      readonly mapping?: ColumnMapping | undefined;
      /** Which column feeds each attribute (CR-261); guessed from the headers when left out. */
      readonly attributes?: AttributeMapping | undefined;
    }
  | { readonly source: "domains"; readonly domains: string }
  | { readonly source: "discovery"; readonly companies: readonly FoundCompany[] };

const SAMPLES = 3;

export interface ImportColumn {
  readonly index: number;
  readonly header: string;
  /** The first few values, for the person to recognise the column. */
  readonly samples: readonly string[];
}

export interface ImportPreview {
  readonly columns: readonly ImportColumn[];
  readonly mapping: ColumnMapping;
  readonly attributes: AttributeMapping;
  readonly rows: number;
  readonly companies: number;
  readonly contacts: number;
  /** The first IMPORT_SKIPS_KEPT of them. */
  readonly skipped: readonly ImportSkip[];
  readonly skippedCount: number;
}

interface Read {
  readonly table: CsvTable | null;
  readonly mapping: ColumnMapping;
  readonly attributes: readonly AttributeColumn[];
  readonly rows: number;
  readonly candidates: Candidates;
}

async function read(
  db: Database,
  workspaceId: Id<"ws">,
  input: ImportInput,
  requireDomain: boolean,
): Promise<Read> {
  if (input.source !== "csv") {
    const candidates =
      input.source === "domains"
        ? candidatesOfDomains(input.domains)
        : candidatesOfFound(input.companies);
    const rows = candidates.companies.length + candidates.skipped.length;
    return { table: null, mapping: {}, attributes: [], rows, candidates };
  }
  const table = parseCsv(input.csv);
  if (table.headers.length > IMPORT_COLUMNS_MAX)
    throw new AppError(IMPORT_ERRORS.tooManyColumns, {
      details: { columns: table.headers.length, max: IMPORT_COLUMNS_MAX },
    });
  const mapping = checkMapping(
    input.mapping ?? guessMapping(table.headers),
    table.headers.length,
    requireDomain,
  );
  const definitions = await importableAttributes(db, workspaceId);
  const attributes = checkAttributes(
    input.attributes ?? guessAttributes(table.headers, mapping, definitions),
    mapping,
    table.headers.length,
    definitions,
  );
  return {
    table,
    mapping,
    attributes,
    rows: table.rows.length,
    candidates: candidatesOfCsv(table, mapping, attributes),
  };
}

function columnsOf(table: CsvTable | null): ImportColumn[] {
  if (table === null) return [];
  return table.headers.map((header, index) => ({
    index,
    header,
    samples: table.rows
      .map((row) => row[index] ?? "")
      .filter((value) => value !== "")
      .slice(0, SAMPLES),
  }));
}

export async function previewImport(
  db: Database,
  workspaceId: Id<"ws">,
  input: ImportInput,
): Promise<ImportPreview> {
  const { table, mapping, attributes, rows, candidates } = await read(
    db,
    workspaceId,
    input,
    false,
  );
  const plan: ImportPlan = await planImport(db, workspaceId, candidates);
  return {
    columns: columnsOf(table),
    mapping,
    attributes: Object.fromEntries(
      attributes.map(({ definition, column }) => [definition.id, column]),
    ),
    rows,
    companies: plan.companies.length,
    contacts: plan.contacts.length,
    ...skipsOf(plan.skipped),
  };
}

export interface ImportContext extends LargeImportContext {
  readonly db: Database;
  readonly newId: IdFactory;
  /** A member's agent asked for the import, not the member. */
  readonly byAgent: boolean;
}

export async function runImport(context: ImportContext, input: ImportInput): Promise<ImportRow> {
  const { table, mapping, attributes, rows, candidates } = await read(
    context.db,
    context.workspaceId,
    input,
    true,
  );
  const record: ImportRecord = {
    source: input.source,
    fileName: input.source === "csv" ? input.fileName : null,
    mapping:
      table === null
        ? null
        : {
            ...mappingByHeader(mapping, table.headers),
            ...attributesByHeader(attributes, table.headers),
          },
    rows,
    byAgent: context.byAgent,
  };
  if (rows > IMPORT_ROWS_MAX) return await startLargeImport(context, candidates, record);
  const plan = await planImport(context.db, context.workspaceId, candidates);
  return await saveImport({ ...context, now: context.runtime.now }, plan, record);
}
