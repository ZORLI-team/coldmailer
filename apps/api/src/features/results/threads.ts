/**
 * The threads behind a result (AC-F043-3): for one group (a persona, an
 * angle, a subject line, a step, a mailbox, a writer, or every send) and one
 * measure, the enrolments counted, newest first, each with its thread when it
 * has one. Sends are listed once per enrolment; replies, positive replies,
 * unsubscribes, bounces and booked meetings by the enrolment's outcome; drafts
 * by who wrote them. Only threads of the mailboxes the caller passes (those the member
 * may open) are answered; one not threaded yet is listed without a link.
 */
import { RESULTS_THREADS_PAGE_SIZE } from "@ce/core/constants";
import {
  and,
  desc,
  eq,
  gte,
  inJsonList,
  isNotNull,
  messages,
  resultDrafts,
  resultEnrollments,
  resultSends,
  type ScopedRepository,
} from "@ce/db";
import type { VisibleMailbox } from "../inbox/visible.ts";
import type { ResultDimension } from "./keys.ts";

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
  offset: number;
}

export interface ResultThread {
  enrollmentId: string | null;
  threadId: string | null;
  contactId: string | null;
  companyId: string | null;
  mailboxId: string | null;
  intent: string | null;
  at: number;
  /** Whether there is a thread to open. */
  readable: boolean;
}

interface Found {
  enrollmentId: string | null;
  threadId: string | null;
  mailboxId: string | null;
  at: number;
  /** The step message whose thread stands for the enrolment when no reply named one. */
  messageId: string | null;
}

const page = (offset: number) => ({ limit: RESULTS_THREADS_PAGE_SIZE, offset });
type Condition = ReturnType<typeof eq>;
const all = (...parts: (Condition | undefined)[]) =>
  and(...parts.filter((part) => part !== undefined));

async function sends(workspace: ScopedRepository, query: ThreadsQuery): Promise<Found[]> {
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
  const rows = await workspace.select(resultSends, {
    where: all(
      gte(resultSends.sentAt, query.since),
      query.campaignId === null ? undefined : eq(resultSends.campaignId, query.campaignId),
      column,
    ),
    orderBy: [desc(resultSends.sentAt), desc(resultSends.messageId)],
    ...page(query.offset),
  });
  return rows.map((row) => ({
    enrollmentId: row.enrollmentId,
    threadId: null,
    mailboxId: row.mailboxId,
    at: row.sentAt,
    messageId: row.messageId,
  }));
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
    ...REPLY,
    counted: eq(resultEnrollments.unsubscribed, true),
    at: resultEnrollments.unsubscribedAt,
    time: "unsubscribedAt",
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

async function outcomes(workspace: ScopedRepository, query: ThreadsQuery): Promise<Found[]> {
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
  const rows = await workspace.select(resultEnrollments, {
    where: all(
      counted,
      gte(at, query.since),
      query.campaignId === null ? undefined : eq(resultEnrollments.campaignId, query.campaignId),
      column,
    ),
    orderBy: [desc(at), desc(resultEnrollments.enrollmentId)],
    ...page(query.offset),
  });
  return rows.map((row) => ({
    enrollmentId: row.enrollmentId,
    threadId: row.threadId,
    mailboxId: row[outcome.mailbox],
    at: row[outcome.time] ?? row.enrolledAt,
    messageId: null,
  }));
}

async function drafts(workspace: ScopedRepository, query: ThreadsQuery): Promise<Found[]> {
  const split = query.key.indexOf(":");
  const kind = query.key.slice(0, split) === "reply" ? "reply" : "first_email";
  const rows = await workspace.select(resultDrafts, {
    where: all(
      gte(resultDrafts.at, query.since),
      eq(resultDrafts.kind, kind),
      eq(resultDrafts.modelKey, query.key.slice(split + 1)),
      query.measure === "unedited" ? eq(resultDrafts.edited, false) : undefined,
      query.campaignId === null ? undefined : eq(resultDrafts.campaignId, query.campaignId),
    ),
    orderBy: [desc(resultDrafts.at), desc(resultDrafts.key)],
    ...page(query.offset),
  });
  return rows.map((row) => ({
    enrollmentId: row.enrollmentId,
    threadId: row.threadId,
    mailboxId: row.mailboxId,
    at: row.at,
    messageId: null,
  }));
}

/** Fills in each thread from its step messages (the first step when none is named). */
async function withThreads(workspace: ScopedRepository, found: Found[]): Promise<Found[]> {
  const keys = found
    .filter((each) => each.threadId === null && each.enrollmentId !== null)
    .map((each) => `${each.enrollmentId ?? ""}:1`);
  const ids = found.flatMap((each) => (each.messageId === null ? [] : [each.messageId]));
  if (keys.length === 0 && ids.length === 0) return found;
  const [byIdRows, byKeyRows] = await Promise.all([
    ids.length === 0 ? [] : workspace.select(messages, { where: inJsonList(messages.id, ids) }),
    keys.length === 0
      ? []
      : workspace.select(messages, { where: inJsonList(messages.idempotencyKey, keys) }),
  ]);
  const byId = new Map(byIdRows.map((row) => [row.id, row]));
  const byKey = new Map(byKeyRows.map((row) => [row.idempotencyKey ?? "", row]));
  return found.map((each) => {
    const message =
      each.messageId === null
        ? byKey.get(`${each.enrollmentId ?? ""}:1`)
        : byId.get(each.messageId);
    return {
      ...each,
      threadId: each.threadId ?? message?.threadId ?? null,
      mailboxId: each.mailboxId ?? message?.mailboxId ?? null,
    };
  });
}

/** One page of the threads behind a result, and the offset of the next page. */
export async function resultThreads(
  workspace: ScopedRepository,
  query: ThreadsQuery,
  visible: readonly VisibleMailbox[],
): Promise<{ items: ResultThread[]; next: number | null }> {
  const read =
    query.measure === "sent"
      ? sends
      : query.measure === "drafts" || query.measure === "unedited"
        ? drafts
        : outcomes;
  const found = await read(workspace, query);
  const threaded = await withThreads(workspace, found);
  const enrollmentIds = [
    ...new Set(threaded.flatMap((each) => (each.enrollmentId === null ? [] : [each.enrollmentId]))),
  ];
  const facts =
    enrollmentIds.length === 0
      ? []
      : await workspace.select(resultEnrollments, {
          where: inJsonList(resultEnrollments.enrollmentId, enrollmentIds),
        });
  const byEnrollment = new Map(facts.map((row) => [row.enrollmentId, row]));
  const access = new Map(visible.map((mailbox) => [mailbox.id, mailbox.access]));
  const seen = new Set<string>();
  const items: ResultThread[] = [];
  for (const each of threaded) {
    const shown = each.mailboxId === null ? undefined : access.get(each.mailboxId);
    const once = each.enrollmentId ?? each.threadId ?? "";
    if (shown === undefined || seen.has(once)) continue;
    seen.add(once);
    const fact = each.enrollmentId === null ? undefined : byEnrollment.get(each.enrollmentId);
    items.push({
      enrollmentId: each.enrollmentId,
      threadId: each.threadId,
      contactId: fact?.contactId ?? null,
      companyId: fact?.companyId ?? null,
      mailboxId: each.mailboxId,
      intent: fact?.intent ?? null,
      at: each.at,
      readable: shown !== "metadata" && each.threadId !== null,
    });
  }
  return {
    items,
    next: found.length === RESULTS_THREADS_PAGE_SIZE ? query.offset + found.length : null,
  };
}
