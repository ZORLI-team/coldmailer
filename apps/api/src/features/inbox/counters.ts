/**
 * The inbox's thread index and filter counters (AC-F028-1, AC-F028-2). A
 * thread's `inbox_threads` row is worked out by D1 from `threads`,
 * `messages`, `thread_participants` and `triage_results` inside the batch of
 * the handler that saw it change, and the counters move with it in the same
 * batch: the thread is taken out of the counters it was in, refreshed, and
 * counted again where it now belongs. Every value is read inside the batch's
 * transaction, so handlers that run at once for one thread never lose a
 * change or count twice, and nothing is ever recounted per mailbox.
 */
import type { Id } from "@ce/core/ids";
import {
  and,
  desc,
  eq,
  gt,
  increment,
  inArray,
  inboxThreads,
  isNull,
  messages,
  ne,
  notInArray,
  or,
  threadCounters,
  threadParticipants,
  threads,
  triageResults,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { INTENT_TABLE, TRIAGE_INTENTS } from "../triage/intents.ts";

/** The filters with a counter: everything, waiting for a reply, Needs a look, then one per intent. */
export const INBOX_FILTERS = Object.freeze([
  "all",
  "needs_reply",
  "needs_review",
  ...TRIAGE_INTENTS,
] as const);
export type InboxFilter = (typeof INBOX_FILTERS)[number];

/** Intents that ask for no reply (docs/REFERENCE.md, Triage: "Draft a reply" is No or Never). */
export const NO_REPLY_INTENTS = Object.freeze(
  TRIAGE_INTENTS.filter((intent) => INTENT_TABLE[intent].reply === "none"),
);

/** Messages that count in a thread: sent and received ones, not attempts. */
const COUNTED_STATUSES = ["sent", "received"] as const;

export interface IndexTarget {
  readonly threadId: Id<"thr">;
  readonly mailboxId: Id<"mbx">;
}

/** The filter condition of `filter` over `inbox_threads` (null: every thread). */
export function filterCondition(filter: InboxFilter) {
  if (filter === "all") return undefined;
  if (filter === "needs_reply") return eq(inboxThreads.needsReply, true);
  if (filter === "needs_review") return eq(inboxThreads.triageStatus, "needs_review");
  return eq(inboxThreads.intent, filter);
}

/** One statement per kind of counter: add `delta` to each counter the thread is in now. */
function moveCounters(
  repository: ScopedRepository,
  target: IndexTarget,
  delta: number,
): ScopedQuery<unknown>[] {
  const listed = and(eq(inboxThreads.threadId, target.threadId), gt(inboxThreads.messageCount, 0));
  const counter = (condition: ReturnType<typeof eq>) =>
    repository.update(
      threadCounters,
      { count: increment(threadCounters.count, delta) },
      and(eq(threadCounters.mailboxId, target.mailboxId), condition),
    );
  const fixed = (name: "all" | "needs_reply" | "needs_review", where: ReturnType<typeof and>) =>
    repository.update(
      threadCounters,
      { count: increment(threadCounters.count, delta) },
      and(
        eq(threadCounters.mailboxId, target.mailboxId),
        eq(threadCounters.counter, name),
        repository.exists(inboxThreads, where),
      ),
    );
  return [
    fixed("all", listed),
    fixed("needs_reply", and(listed, eq(inboxThreads.needsReply, true))),
    fixed("needs_review", and(listed, eq(inboxThreads.triageStatus, "needs_review"))),
    counter(
      eq(
        threadCounters.counter,
        repository.first(inboxThreads, inboxThreads.intent, { where: listed }),
      ),
    ),
  ];
}

/** The thread's row, worked out from the tables the inbound sync and triage write. */
function refresh(repository: ScopedRepository, target: IndexTarget): ScopedQuery<unknown> {
  const thread = { where: eq(threads.id, target.threadId) };
  const counted = and(
    eq(messages.threadId, target.threadId),
    inArray(messages.status, [...COUNTED_STATUSES]),
  );
  const newestMessage = {
    where: counted,
    orderBy: [desc(messages.sentAt), desc(messages.createdAt), desc(messages.id)],
  };
  const newestLabel = {
    where: eq(triageResults.threadId, target.threadId),
    orderBy: [desc(triageResults.createdAt), desc(triageResults.messageId)],
  };
  return repository.update(
    inboxThreads,
    {
      subject: repository.first(threads, threads.subject, thread),
      contactId: repository.first(threads, threads.contactId, thread),
      companyId: repository.first(threads, threads.companyId, thread),
      lastActivityAt: repository.first(threads, threads.lastMessageAt, thread),
      lastInboundAt: repository.first(threads, threads.lastInboundAt, thread),
      assignedTo: repository.first(threads, threads.assignedTo, thread),
      participants: repository.jsonArray(
        threadParticipants,
        threadParticipants.address,
        eq(threadParticipants.threadId, target.threadId),
      ),
      messageCount: repository.count(messages, counted),
      lastDirection: repository.first(messages, messages.direction, newestMessage),
      latestMessageId: repository.first(messages, messages.id, newestMessage),
      intent: repository.first(triageResults, triageResults.intent, newestLabel),
      triageStatus: repository.first(triageResults, triageResults.status, newestLabel),
    },
    eq(inboxThreads.threadId, target.threadId),
  );
}

/**
 * Waiting for a reply: they wrote last, and their intent asks for one or is
 * not settled yet. An intent that waits for a person's look ("may ask to
 * stop") hides nothing (CR-221).
 */
function deriveNeedsReply(repository: ScopedRepository, target: IndexTarget) {
  const thread = eq(inboxThreads.threadId, target.threadId);
  const noReply = [...NO_REPLY_INTENTS];
  return [
    repository.update(
      inboxThreads,
      { needsReply: true },
      and(
        thread,
        eq(inboxThreads.lastDirection, "inbound"),
        or(
          isNull(inboxThreads.intent),
          notInArray(inboxThreads.intent, noReply),
          ne(inboxThreads.triageStatus, "completed"),
        ),
      ),
    ),
    repository.update(
      inboxThreads,
      { needsReply: false },
      and(
        thread,
        or(
          isNull(inboxThreads.lastDirection),
          ne(inboxThreads.lastDirection, "inbound"),
          and(inArray(inboxThreads.intent, noReply), eq(inboxThreads.triageStatus, "completed")),
        ),
      ),
    ),
  ];
}

/**
 * The statements that bring a thread's inbox row and its mailbox's counters
 * up to date, for a handler's batch. `subject` and `at` only fill the row
 * the first time; everything else is read from the source tables.
 */
export function reindexThread(
  repository: ScopedRepository,
  target: IndexTarget,
  seed: { subject: string; at: number },
): ScopedQuery<unknown>[] {
  return [
    repository.insert(
      threadCounters,
      INBOX_FILTERS.map((counter) => ({ mailboxId: target.mailboxId, counter, count: 0 })),
      { ignoreConflicts: true },
    ),
    repository.insert(
      inboxThreads,
      {
        threadId: target.threadId,
        mailboxId: target.mailboxId,
        subject: seed.subject,
        participants: [],
        contactId: null,
        companyId: null,
        lastActivityAt: seed.at,
        lastInboundAt: null,
        lastDirection: null,
        latestMessageId: null,
        messageCount: 0,
        intent: null,
        triageStatus: null,
        needsReply: false,
      },
      { ignoreConflicts: true },
    ),
    ...moveCounters(repository, target, -1),
    refresh(repository, target),
    ...deriveNeedsReply(repository, target),
    ...moveCounters(repository, target, 1),
  ];
}
