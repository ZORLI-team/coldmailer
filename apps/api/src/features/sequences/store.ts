/**
 * Reading sequences and enrolments through the scoped repository (F-032).
 * Every query names the workspace; lists are paged by id (ULIDs sort by
 * time) with SEQUENCES_PAGE_SIZE rows a page.
 */
import { SEQUENCES_PAGE_SIZE } from "@ce/core/constants";
import { parseId, type Id } from "@ce/core/ids";
import {
  and,
  asc,
  desc,
  enrollments,
  eq,
  gte,
  inArray,
  sequences,
  sequenceSteps,
  type Database,
  type Row,
  type SQL,
} from "@ce/db";
import {
  afterValue,
  anyOf,
  byCreation,
  defineList,
  readPage,
  type ListRead,
  type Page,
} from "../../http/lists/index.ts";
import { archivedFilter } from "../archiving/query.ts";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

export type SequenceRow = Row<typeof sequences>;
export type StepRow = Row<typeof sequenceSteps>;
export type EnrollmentRow = Row<typeof enrollments>;

/** The workspace of an enrolment row (always set: enrolments are workspace rows). */
export function workspaceOf(row: Pick<EnrollmentRow, "workspaceId">): Id<"ws"> {
  return parseId(row.workspaceId ?? "", "ws");
}

/** Enrolments whose Workflow still has work: running or waiting. */
export const LIVE_STATUSES = Object.freeze(["active", "paused"] as const);

export async function findSequence(
  db: Database,
  workspaceId: Id<"ws">,
  sequenceId: string,
): Promise<SequenceRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(sequences, {
    where: eq(sequences.id, sequenceId),
    limit: 1,
  });
  return row ?? null;
}

/** The steps of one version, first email first. */
export async function stepsOf(
  db: Database,
  workspaceId: Id<"ws">,
  sequenceId: string,
  version: number,
): Promise<StepRow[]> {
  return await db.forWorkspace(workspaceId).select(sequenceSteps, {
    where: and(eq(sequenceSteps.sequenceId, sequenceId), eq(sequenceSteps.version, version)),
    orderBy: [asc(sequenceSteps.position)],
  });
}

/** The workspace's sequences, newest first. */
export const SEQUENCES = defineList({
  sorts: byCreation(sequences.id),
  defaultSort: "-createdAt",
  filters: { archived: archivedFilter(sequences.archivedAt) },
  countable: true,
  pageSize: SEQUENCES_PAGE_SIZE,
  legacy: afterValue("before", z.string().regex(idPattern("seq"))),
});

/** A sequence's or campaign's enrolments, newest first. */
export const ENROLLMENTS = defineList({
  sorts: byCreation(enrollments.id),
  defaultSort: "-createdAt",
  filters: {
    status: anyOf(
      enrollments.status,
      z.enum(enrollments.status.enumValues),
      "Only enrolments in this state.",
    ),
    mailboxId: anyOf(
      enrollments.mailboxId,
      z.string().regex(idPattern("mbx")),
      "Only enrolments that send from this mailbox.",
    ),
  },
  countable: true,
  pageSize: SEQUENCES_PAGE_SIZE,
  legacy: afterValue("before", z.string().regex(idPattern("enr"))),
});

export async function findEnrollment(
  db: Database,
  workspaceId: Id<"ws">,
  enrollmentId: string,
): Promise<EnrollmentRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(enrollments, {
    where: eq(enrollments.id, enrollmentId),
    limit: 1,
  });
  return row ?? null;
}

/** One page of the enrolments among `made`: a sequence's, or a campaign's. */
export async function enrollmentPage(
  db: Database,
  workspaceId: Id<"ws">,
  made: SQL | undefined,
  read: ListRead<string>,
): Promise<Page<EnrollmentRow, string>> {
  return await readPage(db.forWorkspace(workspaceId), enrollments, read, made);
}

/** A running or waiting enrolment of the address in the workspace, if any. */
export async function liveEnrollmentOf(
  db: Database,
  workspaceId: Id<"ws">,
  address: string,
): Promise<EnrollmentRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(enrollments, {
    where: and(eq(enrollments.address, address), inArray(enrollments.status, LIVE_STATUSES)),
    limit: 1,
  });
  return row ?? null;
}

/**
 * Where a new enrolment at a company starts accounting for replies (CR-061):
 * when colleagues there are held for a reply waiting for triage, the oldest
 * point any of them is held from, so the same replies hold the new one too
 * and triage of them lets it go as it lets them go; otherwise `now`.
 */
export async function companyRepliesSeenAt(
  db: Database,
  workspaceId: Id<"ws">,
  companyDomain: string | null,
  now: number,
): Promise<number> {
  if (companyDomain === null) return now;
  const [held] = await db.forWorkspace(workspaceId).select(enrollments, {
    where: and(
      eq(enrollments.companyDomain, companyDomain),
      eq(enrollments.status, "paused"),
      eq(enrollments.pauseReason, "reply"),
    ),
    orderBy: [asc(enrollments.repliesSeenAt)],
    limit: 1,
  });
  return held === undefined ? now : Math.min(now, held.repliesSeenAt);
}

/**
 * Whether the company was stopped (`company_replied`, or `meeting_booked`,
 * CR-158) by any of its
 * enrolments since `since` (when the asking enrolment began). A stop from
 * before then is not counted: enrolling someone there again later is a
 * person's choice, so an old reply does not block the company for ever (CR-139).
 */
export async function companyStopped(
  db: Database,
  workspaceId: Id<"ws">,
  companyDomain: string,
  since: number,
): Promise<boolean> {
  const rows = await db.forWorkspace(workspaceId).select(enrollments, {
    where: and(
      eq(enrollments.companyDomain, companyDomain),
      inArray(enrollments.stopReason, ["company_replied", "meeting_booked"]),
      gte(enrollments.updatedAt, since),
    ),
    limit: 1,
  });
  return rows.length > 0;
}

/**
 * The first emails of the enrolment and of every enrolment of its contact or
 * company (newest SEQUENCES_PAGE_SIZE of each), one indexed query apiece.
 */
export async function relatedFirstMessages(db: Database, row: EnrollmentRow): Promise<string[]> {
  const workspace = db.forWorkspace(workspaceOf(row));
  const newest = { orderBy: [desc(enrollments.id)], limit: SEQUENCES_PAGE_SIZE };
  const [byAddress, byCompany] = await db.batch([
    workspace.select(enrollments, { where: eq(enrollments.address, row.address), ...newest }),
    workspace.select(enrollments, {
      where: eq(enrollments.companyDomain, row.companyDomain ?? ""),
      ...newest,
    }),
  ]);
  const ids = [row, ...byAddress, ...(row.companyDomain === null ? [] : byCompany)].flatMap(
    (each) => (each.firstMessageId === null ? [] : [each.firstMessageId]),
  );
  return [...new Set(ids)];
}
