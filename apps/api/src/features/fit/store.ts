/**
 * The fit rows (F-038): one per company, rewritten by each research run
 * that scores it, and the rejected list, newest company first, a page of
 * FIT_PAGE_SIZE at a time (AC-F038-3). Every change commits with its event
 * in one batch (CL-ARCH-06).
 */
import { FIT_PAGE_SIZE } from "@ce/core/constants";
import {
  and,
  desc,
  eq,
  fitScores,
  lt,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";

export type FitRow = Row<typeof fitScores>;
export type FitFields = Omit<FitRow, "workspaceId" | "createdAt" | "updatedAt">;

export async function fitOf(
  workspace: ScopedRepository,
  companyId: string,
): Promise<FitRow | null> {
  const [row] = await workspace.select(fitScores, {
    where: eq(fitScores.companyId, companyId),
    limit: 1,
  });
  return row ?? null;
}

/** Writes the company's row: a new one, or over the last run's. */
export function saveFitQuery(
  workspace: ScopedRepository,
  existing: FitRow | null,
  fields: FitFields,
): ScopedQuery<unknown> {
  if (existing === null) return workspace.insert(fitScores, fields);
  return workspace.update(fitScores, fields, eq(fitScores.companyId, fields.companyId));
}

export interface RejectedPage {
  readonly items: readonly FitRow[];
  /** The `before` of the next page, or null on the last. */
  readonly next: string | null;
}

/** The rejected companies, newest first. */
export async function rejectedPage(
  workspace: ScopedRepository,
  before: string | null,
): Promise<RejectedPage> {
  const rejected = eq(fitScores.status, "rejected");
  const rows = await workspace.select(fitScores, {
    where: before === null ? rejected : and(rejected, lt(fitScores.companyId, before)),
    orderBy: [desc(fitScores.companyId)],
    limit: FIT_PAGE_SIZE + 1,
  });
  const items = rows.slice(0, FIT_PAGE_SIZE);
  return {
    items,
    next: rows.length > FIT_PAGE_SIZE ? (items.at(-1)?.companyId ?? null) : null,
  };
}

/** Moves a rejected company back: accepted by a person, its reason and score kept. */
export function moveBackQuery(
  workspace: ScopedRepository,
  companyId: string,
  actor: string,
  now: number,
): ScopedQuery<unknown> {
  return workspace.update(
    fitScores,
    { status: "accepted", source: "person", movedBackBy: actor, movedBackAt: now },
    and(eq(fitScores.companyId, companyId), eq(fitScores.status, "rejected")),
  );
}
