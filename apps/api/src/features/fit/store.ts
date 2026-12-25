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
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import {
  afterText,
  anyOf,
  defineList,
  readPage,
  type ListRead,
  type Page,
} from "../../http/lists/index.ts";
import { ID_BODY_PATTERN, idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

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

const SEPARATOR = "~";

/** The rejected companies (one row per persona that rejected them), newest company first. */
export const REJECTED = defineList({
  sorts: {
    companyCreatedAt: [
      { field: "companyId", column: fitScores.companyId },
      { field: "personaId", column: fitScores.personaId },
    ],
  },
  defaultSort: "-companyCreatedAt",
  filters: {
    personaId: anyOf(
      fitScores.personaId,
      z.string().regex(idPattern("prs")),
      "Only companies rejected for this persona.",
    ),
  },
  pageSize: FIT_PAGE_SIZE,
  legacy: afterText(
    "before",
    z.string().regex(new RegExp(`^co_${ID_BODY_PATTERN}${SEPARATOR}prs_${ID_BODY_PATTERN}$`)),
    (value) => value.split(SEPARATOR),
    (last) => last.join(SEPARATOR),
  ),
});

export async function rejectedPage(
  workspace: ScopedRepository,
  read: ListRead<string>,
): Promise<Page<FitRow, string>> {
  return await readPage(workspace, fitScores, read, eq(fitScores.status, "rejected"));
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
