/**
 * Research batches' rows (CR-121): a persona's latest batch, the
 * batch of a request's correlation id, and changes made under the batch's
 * `revision`, so two writers (two runs finishing at once) never undo each
 * other's: a change that finds the revision moved reads the row again and
 * tries again.
 */
import {
  and,
  companies,
  companyOnDoNotContact,
  desc,
  eq,
  lt,
  inArray,
  isNull,
  not,
  or,
  researchBatches,
  researchBriefs,
  type ResearchBatchItem,
  type Row,
  type RowChanges,
  type ScopedRepository,
  inJsonList,
} from "@ce/db";
import { RESEARCH_BATCH_MAX_COMPANIES } from "@ce/core/constants";
import { slices } from "../../import/chunks.ts";
import { doNotContactLists } from "../../import/dnc.ts";

export type BatchRow = Row<typeof researchBatches>;
export type BatchItem = ResearchBatchItem;

/** Reads rows for many ids in slices D1 can bind (a batch names up to RESEARCH_BATCH_MAX_COMPANIES). */
async function bySlices<T>(
  ids: readonly string[],
  read: (slice: string[]) => PromiseLike<T[]>,
): Promise<T[]> {
  const out: T[] = [];
  for (const slice of slices([...new Set(ids)])) out.push(...(await read(slice)));
  return out;
}

export async function companiesOf(workspace: ScopedRepository, ids: readonly string[]) {
  return await bySlices(ids, (slice) =>
    workspace.select(companies, { where: inJsonList(companies.id, slice) }),
  );
}

export async function briefsFor(workspace: ScopedRepository, ids: readonly string[]) {
  return await bySlices(ids, (slice) =>
    workspace.select(researchBriefs, { where: inJsonList(researchBriefs.companyId, slice) }),
  );
}

export async function batchById(workspace: ScopedRepository, id: string): Promise<BatchRow | null> {
  const [row] = await workspace.select(researchBatches, {
    where: eq(researchBatches.id, id),
    limit: 1,
  });
  return row ?? null;
}

/** The persona's newest batch, or null. */
export async function latestBatch(
  workspace: ScopedRepository,
  personaId: string,
): Promise<BatchRow | null> {
  const [row] = await workspace.select(researchBatches, {
    where: eq(researchBatches.personaId, personaId),
    orderBy: [desc(researchBatches.createdAt), desc(researchBatches.id)],
    limit: 1,
  });
  return row ?? null;
}

/** The batch whose runs carry this correlation id, running or ended, or null. */
export async function batchOfRuns(
  workspace: ScopedRepository,
  correlationId: string,
): Promise<BatchRow | null> {
  const [row] = await workspace.select(researchBatches, {
    where: eq(researchBatches.correlationId, correlationId),
    orderBy: [desc(researchBatches.createdAt), desc(researchBatches.id)],
    limit: 1,
  });
  return row ?? null;
}

export type BatchChange = RowChanges<typeof researchBatches>;

/**
 * Applies `change` to the batch under its revision; `change` answers null
 * to leave the row as it is. Answers the row as written (or as read, when
 * nothing changed), or null when the batch is gone.
 */
export async function changeBatch(
  workspace: ScopedRepository,
  id: string,
  change: (row: BatchRow) => BatchChange | null,
): Promise<BatchRow | null> {
  for (;;) {
    const row = await batchById(workspace, id);
    if (row === null) return null;
    const changes = change(row);
    if (changes === null) return row;
    const written = await writeIfUnchanged(workspace, row, changes);
    if (written !== null) return written;
  }
}

/** Writes `changes` if the batch is still at `row`'s revision; answers the row written, or null. */
export async function writeIfUnchanged(
  workspace: ScopedRepository,
  row: BatchRow,
  changes: BatchChange,
): Promise<BatchRow | null> {
  const [written] = await workspace.update(
    researchBatches,
    { ...changes, revision: row.revision + 1 },
    and(eq(researchBatches.id, row.id), eq(researchBatches.revision, row.revision)),
  );
  return written ?? null;
}

/** The items with one company's item replaced. */
export function withItem(
  items: readonly BatchItem[],
  companyId: string,
  next: Partial<BatchItem>,
): BatchItem[] {
  return items.map((item) => (item.companyId === companyId ? { ...item, ...next } : item));
}

/** Brief statuses that count as researched for the brief's persona version. */
const RESEARCHED = ["completed", "thin"] as const;

/**
 * Companies that still wait for research for this persona version: never
 * researched for it (or only failed), no run going, not archived, and not on
 * the do-not-contact list. A filter for `companies`.
 */
export function waitingFilter(
  workspace: ScopedRepository,
  personaId: string,
  personaVersion: number,
) {
  const done = or(
    eq(researchBriefs.status, "running"),
    and(eq(researchBriefs.personaId, personaId), eq(researchBriefs.status, "waiting")),
    and(
      eq(researchBriefs.personaId, personaId),
      eq(researchBriefs.personaVersion, personaVersion),
      inArray(researchBriefs.status, [...RESEARCHED]),
    ),
  );
  return and(
    isNull(companies.archivedAt),
    not(inArray(companies.id, workspace.values(researchBriefs, researchBriefs.companyId, done))),
    not(companyOnDoNotContact()),
  );
}

/**
 * Companies waiting for research for the persona version, newest first,
 * `limit` of them; with `after`, only those that come after that company.
 */
export async function waitingCompanies(
  workspace: ScopedRepository,
  personaId: string,
  personaVersion: number,
  { limit, after }: { readonly limit: number; readonly after?: string | undefined },
) {
  return await workspace.select(companies, {
    where: and(
      waitingFilter(workspace, personaId, personaVersion),
      after === undefined ? undefined : lt(companies.id, after),
    ),
    orderBy: [desc(companies.id)],
    limit,
  });
}

/** The next waiting companies as a batch's items: those on the do-not-contact list skipped. */
export async function waitingItems(
  workspace: ScopedRepository,
  personaId: string,
  personaVersion: number,
  after?: string,
): Promise<BatchItem[]> {
  const rows = await waitingCompanies(workspace, personaId, personaVersion, {
    limit: RESEARCH_BATCH_MAX_COMPANIES,
    after,
  });
  const blocked = await doNotContactLists.blocked(
    workspace,
    rows.map((row) => row.domain),
  );
  return rows.map((row) => {
    const skipped = blocked.has(row.domain);
    return {
      companyId: row.id,
      state: skipped ? "skipped" : "queued",
      runId: null,
      reason: skipped ? "do_not_contact" : null,
    };
  });
}

/** Whether a brief counts as researched for this persona version. */
export function isResearchedFor(
  brief: Pick<Row<typeof researchBriefs>, "status" | "personaId" | "personaVersion">,
  personaId: string,
  personaVersion: number,
): boolean {
  return (
    brief.personaId === personaId &&
    brief.personaVersion === personaVersion &&
    (RESEARCHED as readonly string[]).includes(brief.status)
  );
}
