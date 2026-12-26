/**
 * The rows a result counted (AC-F043-3), a page of them, newest first: each
 * measure reads its own table. `threads.ts` finds the thread of each.
 */
import { RESULTS_THREADS_PAGE_SIZE } from "@ce/core/constants";
import {
  and,
  coalesceOf,
  eq,
  gte,
  isNotNull,
  resultDrafts,
  resultEnrollments,
  resultSends,
  type ScopedRepository,
} from "@ce/db";
import type { ResultDimension } from "./keys.ts";
import {
  BY_OFFSET,
  defineList,
  listRead,
  type ListQuery,
  type OrderKey,
  type Page,
} from "../../http/lists/index.ts";

export const RESULT_MEASURES = Object.freeze([
  "sent",
  "replied",
  "positive",
  "unsubscribed",
  "bounced",
  "meetings",
  "drafts",
  "unedited",
] as const);
export type ResultMeasure = (typeof RESULT_MEASURES)[number];

export interface ThreadsQuery {
  dimension: Exclude<ResultDimension, "domain">;
  key: string;
  measure: ResultMeasure;
  campaignId: string | null;
  /** Epoch milliseconds of the period's first day. */
  since: number;
}

/** Every measure reads its own table, newest first; the caller gives no order. */
export const RESULT_THREADS = Object.freeze({
  pageSize: RESULTS_THREADS_PAGE_SIZE,
  legacy: BY_OFFSET,
});
const newest = (at: OrderKey, key: OrderKey) =>
  defineList({ ...RESULT_THREADS, sorts: { at: [at, key] }, defaultSort: "-at", filters: {} });

export interface Found {
  enrollmentId: string | null;
  threadId: string | null;
  mailboxId: string | null;
  at: number;
  /** The step message whose thread stands for the enrolment when no reply named one. */
  messageId: string | null;
}

export type FoundPage = Page<Found, number>;
type Condition = ReturnType<typeof eq>;
const all = (...parts: (Condition | undefined)[]) =>
  and(...parts.filter((part) => part !== undefined));

async function sends(
  workspace: ScopedRepository,
  query: ThreadsQuery,
  paging: ListQuery,
): Promise<FoundPage> {
  const column = {
    total: undefined,
    persona: eq(resultSends.personaId, query.key),
    angle: eq(resultSends.angleKey, query.key),
    why_now: eq(resultSends.whyNow, query.key),
    subject: eq(resultSends.subjectKey, query.key),
    step: eq(resultSends.position, Number(query.key)),
    mailbox: eq(resultSends.mailboxId, query.key),
    model: eq(resultSends.angleModel, query.key.slice(query.key.indexOf(":") + 1)),
  }[query.dimension];
  const read = listRead(
    newest(
      { field: "sentAt", column: resultSends.sentAt },
      { field: "messageId", column: resultSends.messageId },
    ),
    paging,
  );
  const found = await workspace.select(resultSends, {
    ...read,
    where: all(
      gte(resultSends.sentAt, query.since),
      query.campaignId === null ? undefined : eq(resultSends.campaignId, query.campaignId),
      column,
      read.where,
    ),
  });
  const { rows, ...next } = read.pageOf(found);
  const items = rows.map((row) => ({
    enrollmentId: row.enrollmentId,
    threadId: null,
    mailboxId: row.mailboxId,
    at: row.sentAt,
    messageId: row.messageId,
  }));
  return { rows: items, ...next };
}

const REPLY = {
  at: resultEnrollments.repliedAt,
  time: "repliedAt",
  position: resultEnrollments.replyPosition,
  mailboxId: resultEnrollments.replyMailboxId,
  mailbox: "replyMailboxId",
} as const;
/** The columns each of an enrolment's outcomes is read from. */
const OUTCOMES = {
  replied: { ...REPLY, counted: eq(resultEnrollments.replied, true) },
  positive: { ...REPLY, counted: eq(resultEnrollments.positive, true) },
  unsubscribed: {
    counted: eq(resultEnrollments.unsubscribed, true),
    at: resultEnrollments.unsubscribedAt,
    time: "unsubscribedAt",
    position: resultEnrollments.unsubscribePosition,
    mailboxId: resultEnrollments.unsubscribeMailboxId,
    mailbox: "unsubscribeMailboxId",
  },
  bounced: {
    counted: eq(resultEnrollments.bounced, true),
    at: resultEnrollments.bouncedAt,
    time: "bouncedAt",
    position: resultEnrollments.bouncePosition,
    mailboxId: resultEnrollments.bounceMailboxId,
    mailbox: "bounceMailboxId",
  },
  meetings: {
    counted: isNotNull(resultEnrollments.meetingId),
    at: resultEnrollments.meetingAt,
    time: "meetingAt",
    position: resultEnrollments.meetingPosition,
    mailboxId: resultEnrollments.meetingMailboxId,
    mailbox: "meetingMailboxId",
  },
} as const;

async function outcomes(
  workspace: ScopedRepository,
  query: ThreadsQuery,
  paging: ListQuery,
): Promise<FoundPage> {
  const outcome = OUTCOMES[query.measure as keyof typeof OUTCOMES];
  const { counted, at } = outcome;
  const column = {
    total: undefined,
    persona: eq(resultEnrollments.personaId, query.key),
    angle: eq(resultEnrollments.angleKey, query.key),
    why_now: eq(resultEnrollments.whyNow, query.key),
    subject: eq(resultEnrollments.subjectKey, query.key),
    step: eq(outcome.position, Number(query.key)),
    mailbox: eq(outcome.mailboxId, query.key),
    model: eq(resultEnrollments.angleModel, query.key.slice(query.key.indexOf(":") + 1)),
  }[query.dimension];
  const read = listRead(
    newest(
      { field: outcome.time, column: at },
      { field: "enrollmentId", column: resultEnrollments.enrollmentId },
    ),
    paging,
  );
  const found = await workspace.select(resultEnrollments, {
    ...read,
    where: all(
      counted,
      gte(at, query.since),
      // An outcome counts on the day of the first email (CR-139), which is never after it.
      gte(coalesceOf(resultEnrollments.firstSentAt, at), query.since),
      query.campaignId === null ? undefined : eq(resultEnrollments.campaignId, query.campaignId),
      column,
      read.where,
    ),
  });
  const { rows, ...next } = read.pageOf(found);
  const items = rows.map((row) => ({
    enrollmentId: row.enrollmentId,
    threadId: row.threadId,
    mailboxId: row[outcome.mailbox],
    at: row[outcome.time] ?? row.enrolledAt,
    messageId: null,
  }));
  return { rows: items, ...next };
}

async function drafts(
  workspace: ScopedRepository,
  query: ThreadsQuery,
  paging: ListQuery,
): Promise<FoundPage> {
  const split = query.key.indexOf(":");
  const kind = query.key.slice(0, split) === "reply" ? "reply" : "first_email";
  const read = listRead(
    newest({ field: "at", column: resultDrafts.at }, { field: "key", column: resultDrafts.key }),
    paging,
  );
  const found = await workspace.select(resultDrafts, {
    ...read,
    where: all(
      gte(resultDrafts.at, query.since),
      eq(resultDrafts.kind, kind),
      eq(resultDrafts.modelKey, query.key.slice(split + 1)),
      query.measure === "unedited" ? eq(resultDrafts.edited, false) : undefined,
      query.campaignId === null ? undefined : eq(resultDrafts.campaignId, query.campaignId),
      read.where,
    ),
  });
  const { rows, ...next } = read.pageOf(found);
  const items = rows.map((row) => ({
    enrollmentId: row.enrollmentId,
    threadId: row.threadId,
    mailboxId: row.mailboxId,
    at: row.at,
    messageId: null,
  }));
  return { rows: items, ...next };
}

export async function foundPage(
  workspace: ScopedRepository,
  query: ThreadsQuery,
  paging: ListQuery,
): Promise<FoundPage> {
  if (query.measure === "sent") return await sends(workspace, query, paging);
  return await (query.measure === "drafts" || query.measure === "unedited" ? drafts : outcomes)(
    workspace,
    query,
    paging,
  );
}
