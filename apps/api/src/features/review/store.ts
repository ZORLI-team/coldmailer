/**
 * The review queue's reads (F-041): the companies fit scoring accepted
 * whose run wrote an angle no one has reviewed yet, best fit first
 * (REVIEW_PAGE_SIZE at a time), and what each row shows. A decision is one
 * `angle_reviews` row per contact and run, so an angle leaves the queue the
 * moment it is approved or rejected. A contact in a running sequence is not
 * offered again, whatever a later run wrote for them (CR-177).
 */
import { REVIEW_PAGE_SIZE } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { UNFINISHED_TASK_STATUSES } from "@ce/core/tasks";
import {
  and,
  angleReviews,
  angles,
  asc,
  companies,
  contactEmails,
  contacts,
  desc,
  eq,
  fitScores,
  inArray,
  isNull,
  not,
  researchBriefs,
  tasks,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
  inJsonList,
} from "@ce/db";
import { z } from "@hono/zod-openapi";
import type { AngleRow } from "../angles/index.ts";
import { contactBeingEmailed } from "./live.ts";
import {
  anyOf,
  BY_OFFSET,
  defineList,
  readPage,
  type ListRead,
  type Page,
} from "../../http/lists/index.ts";

export type ReviewRow = Row<typeof angleReviews>;
export type ReviewFields = Omit<ReviewRow, "workspaceId" | "createdAt" | "updatedAt">;
export type FitRow = Row<typeof fitScores>;
export type CompanyRow = Row<typeof companies>;
export type ContactRow = Row<typeof contacts>;
export type ContactEmailRow = Row<typeof contactEmails>;
export type BriefRow = Row<typeof researchBriefs>;

/**
 * An angle (the outer query's row) that no one has decided on, for someone
 * no sequence is emailing (CR-177), and that no agent is writing again.
 */
export function unreviewed(workspace: ScopedRepository) {
  return and(
    not(
      workspace.exists(
        angleReviews,
        and(eq(angleReviews.contactId, angles.contactId), eq(angleReviews.runId, angles.runId)),
      ),
    ),
    not(
      workspace.exists(
        contacts,
        and(eq(contacts.id, angles.contactId), contactBeingEmailed(workspace)),
      ),
    ),
    not(
      workspace.exists(
        tasks,
        and(
          eq(tasks.contactId, angles.contactId),
          eq(tasks.runId, angles.runId),
          inArray(tasks.status, [...UNFINISHED_TASK_STATUSES]),
        ),
      ),
    ),
  );
}

/** The review queue, best fit first; a company a rule decided on has no score and stands last. */
export const REVIEW = defineList({
  sorts: {
    score: [
      { field: "score", column: fitScores.score, emptyAs: -1 },
      { field: "companyId", column: fitScores.companyId, descending: true },
      { field: "personaId", column: fitScores.personaId, descending: true },
    ],
  },
  defaultSort: "-score",
  filters: {
    personaId: anyOf(
      fitScores.personaId,
      z.string().regex(idPattern("prs")),
      "Only first emails for this persona.",
    ),
  },
  pageSize: REVIEW_PAGE_SIZE,
  legacy: BY_OFFSET,
});

/** Accepted companies with an angle waiting from the run that scored them. */
export async function queueCompanies(
  workspace: ScopedRepository,
  read: ListRead<number>,
): Promise<Page<FitRow, number>> {
  return await readPage(
    workspace,
    fitScores,
    read,
    and(
      eq(fitScores.status, "accepted"),
      workspace.exists(
        angles,
        and(
          eq(angles.companyId, fitScores.companyId),
          eq(angles.runId, fitScores.runId),
          unreviewed(workspace),
        ),
      ),
    ),
  );
}

/** The unreviewed angles these runs wrote for these companies. */
export async function waitingAngles(
  workspace: ScopedRepository,
  fits: readonly FitRow[],
): Promise<AngleRow[]> {
  if (fits.length === 0) return [];
  const rows = await workspace.select(angles, {
    where: and(
      inJsonList(
        angles.companyId,
        fits.map((fit) => fit.companyId),
      ),
      inJsonList(
        angles.runId,
        fits.map((fit) => fit.runId),
      ),
      unreviewed(workspace),
    ),
    orderBy: [asc(angles.companyId), asc(angles.contactId)],
  });
  const runOf = new Map(fits.map((fit) => [fit.companyId, fit.runId]));
  return rows.filter((row) => runOf.get(row.companyId) === row.runId);
}

/**
 * The contact's angle of `runId`; without one, their newest that waits for a
 * decision while its company fits, else their newest (CR-222).
 */
export async function angleToShow(
  workspace: ScopedRepository,
  contactId: string,
  runId?: string,
): Promise<AngleRow | null> {
  const own = eq(angles.contactId, contactId);
  const newest = async (where: ReturnType<typeof and>) =>
    (await workspace.select(angles, { where, orderBy: [desc(angles.writtenAt)], limit: 1 }))[0] ??
    null;
  if (runId !== undefined) return await newest(and(own, eq(angles.runId, runId)));
  const fits = workspace.exists(
    fitScores,
    and(
      eq(fitScores.companyId, angles.companyId),
      eq(fitScores.runId, angles.runId),
      eq(fitScores.status, "accepted"),
    ),
  );
  return (await newest(and(own, fits, unreviewed(workspace)))) ?? (await newest(own));
}

export async function reviewOf(
  workspace: ScopedRepository,
  contactId: string,
  runId: string,
): Promise<ReviewRow | null> {
  const [row] = await workspace.select(angleReviews, {
    where: and(eq(angleReviews.contactId, contactId), eq(angleReviews.runId, runId)),
    limit: 1,
  });
  return row ?? null;
}

/** Keeps a time zone a person gave, never over one that is known by now. */
export const keepTimeZoneQuery = (
  workspace: ScopedRepository,
  contactId: string,
  timeZone: string,
): ScopedQuery<unknown> =>
  workspace.update(
    contacts,
    { timeZone },
    and(eq(contacts.id, contactId), isNull(contacts.timeZone)),
  );

export function deleteReviewQuery(
  workspace: ScopedRepository,
  contactId: string,
  runId: string,
): ScopedQuery<unknown> {
  return workspace.delete(
    angleReviews,
    and(eq(angleReviews.contactId, contactId), eq(angleReviews.runId, runId)),
  );
}

export function insertReviewQuery(
  workspace: ScopedRepository,
  fields: ReviewFields,
): ScopedQuery<unknown> {
  return workspace.insert(angleReviews, fields);
}

async function byIds<T>(
  ids: readonly string[],
  read: (ids: string[]) => ScopedQuery<T[]>,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  return unique.length === 0 ? [] : await read(unique);
}

export async function companiesById(
  workspace: ScopedRepository,
  ids: readonly string[],
): Promise<CompanyRow[]> {
  return await byIds(ids, (list) =>
    workspace.select(companies, { where: inJsonList(companies.id, list) }),
  );
}

export async function contactsById(
  workspace: ScopedRepository,
  ids: readonly string[],
): Promise<ContactRow[]> {
  return await byIds(ids, (list) =>
    workspace.select(contacts, { where: inJsonList(contacts.id, list) }),
  );
}

/** The checked addresses of these contacts. */
export async function emailsOfContacts(
  workspace: ScopedRepository,
  ids: readonly string[],
): Promise<ContactEmailRow[]> {
  return await byIds(ids, (list) =>
    workspace.select(contactEmails, { where: inJsonList(contactEmails.contactId, list) }),
  );
}

/** The companies' fits for one persona (CR-139: each persona has its own). */
export async function fitsOf(
  workspace: ScopedRepository,
  companyIds: readonly string[],
  personaId: string,
): Promise<FitRow[]> {
  return await byIds(companyIds, (list) =>
    workspace.select(fitScores, {
      where: and(eq(fitScores.personaId, personaId), inJsonList(fitScores.companyId, list)),
    }),
  );
}

/** The companies' research briefs for one persona. */
export async function briefsOf(
  workspace: ScopedRepository,
  companyIds: readonly string[],
  personaId: string,
): Promise<BriefRow[]> {
  return await byIds(companyIds, (list) =>
    workspace.select(researchBriefs, {
      where: and(
        eq(researchBriefs.personaId, personaId),
        inJsonList(researchBriefs.companyId, list),
      ),
    }),
  );
}
