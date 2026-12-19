/**
 * The fit rows (F-038): one per company and persona, rewritten by each of
 * that persona's research runs that scores it (CR-139), and the rejected
 * list, newest company first, a page of FIT_PAGE_SIZE at a time (AC-F038-3). Every change commits with its event
 * in one batch (CL-ARCH-06).
 */
import { FIT_PAGE_SIZE } from "@ce/core/constants";
import {
  and,
  desc,
  eq,
  fitScores,
  lt,
  or,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";

export type FitRow = Row<typeof fitScores>;
export type FitFields = Omit<FitRow, "workspaceId" | "createdAt" | "updatedAt">;

/**
 * The company's fit for `personaId`; without one, the fit last scored for
 * any persona (what a screen about the company shows).
 */
export async function fitOf(
  workspace: ScopedRepository,
  companyId: string,
  personaId?: string | null,
): Promise<FitRow | null> {
  const company = eq(fitScores.companyId, companyId);
  const [row] = await workspace.select(fitScores, {
    where: personaId ? and(company, eq(fitScores.personaId, personaId)) : company,
    orderBy: [desc(fitScores.scoredAt)],
    limit: 1,
  });
  return row ?? null;
}

/** The company's latest rejection, for `personaId` or any persona. */
export async function rejectedFitOf(
  workspace: ScopedRepository,
  companyId: string,
  personaId?: string | null,
): Promise<FitRow | null> {
  const rejected = and(eq(fitScores.companyId, companyId), eq(fitScores.status, "rejected"));
  const [row] = await workspace.select(fitScores, {
    where: personaId ? and(rejected, eq(fitScores.personaId, personaId)) : rejected,
    orderBy: [desc(fitScores.scoredAt)],
    limit: 1,
  });
  return row ?? null;
}

const ofCompanyAndPersona = (companyId: string, personaId: string) =>
  and(eq(fitScores.companyId, companyId), eq(fitScores.personaId, personaId));

/** Writes the company's row for the persona: a new one, or over that persona's last run's. */
export function saveFitQuery(
  workspace: ScopedRepository,
  existing: FitRow | null,
  fields: FitFields,
): ScopedQuery<unknown> {
  if (existing === null) return workspace.insert(fitScores, fields);
  return workspace.update(
    fitScores,
    fields,
    ofCompanyAndPersona(fields.companyId, fields.personaId),
  );
}

export interface RejectedPage {
  readonly items: readonly FitRow[];
  /** The `before` of the next page, or null on the last. */
  readonly next: string | null;
}

/** The cursor of a page that ends at `row`: its company and persona. */
const cursorOf = (row: FitRow) => `${row.companyId}${CURSOR_SEPARATOR}${row.personaId}`;
const CURSOR_SEPARATOR = "~";

/** The rejected companies (one row per persona that rejected them), newest first. */
export async function rejectedPage(
  workspace: ScopedRepository,
  before: string | null,
): Promise<RejectedPage> {
  const rejected = eq(fitScores.status, "rejected");
  const [companyId, personaId = ""] = before?.split(CURSOR_SEPARATOR) ?? [];
  const after =
    companyId === undefined
      ? rejected
      : and(
          rejected,
          or(
            lt(fitScores.companyId, companyId),
            and(eq(fitScores.companyId, companyId), lt(fitScores.personaId, personaId)),
          ),
        );
  const rows = await workspace.select(fitScores, {
    where: after,
    orderBy: [desc(fitScores.companyId), desc(fitScores.personaId)],
    limit: FIT_PAGE_SIZE + 1,
  });
  const items = rows.slice(0, FIT_PAGE_SIZE);
  const last = items.at(-1);
  return { items, next: rows.length > FIT_PAGE_SIZE && last ? cursorOf(last) : null };
}

/** Moves a rejected company back: accepted by a person, its reason and score kept. */
export function moveBackQuery(
  workspace: ScopedRepository,
  row: Pick<FitRow, "companyId" | "personaId">,
  actor: string,
  now: number,
): ScopedQuery<unknown> {
  return workspace.update(
    fitScores,
    { status: "accepted", source: "person", movedBackBy: actor, movedBackAt: now },
    and(ofCompanyAndPersona(row.companyId, row.personaId), eq(fitScores.status, "rejected")),
  );
}
