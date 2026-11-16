/**
 * What storing one message in its thread writes, as scoped queries the
 * caller commits with the message and its events in one batch: the thread
 * (new, or its times moved on), the origin message's thread id when a
 * stored message without a thread opens one, and the thread's new
 * participants. Used by the sync for mail it reads and by the `message.sent`
 * handler for mail the workspace sends, so both thread the same way.
 */
import { newId, type Id } from "@ce/core/ids";
import {
  and,
  eq,
  isNull,
  messages,
  threadParticipants,
  threads,
  type ScopedQuery,
  type ScopedRepository,
  type ThreadParticipantRole,
} from "@ce/db";
import type { KnownParty } from "./directory.ts";
import type { MatchRule, ThreadMatch } from "./match.ts";
import { subjectKeyOf } from "./subject.ts";
import { participantsOf, type MessageRow, type ThreadRow } from "./thread-store.ts";

export interface ThreadScope {
  /** The mailbox's workspace: reads and writes go through its scoped repository. */
  readonly workspace: ScopedRepository;
  readonly mailboxId: Id<"mbx">;
  /** The mailbox's own address, lower case: never a participant. */
  readonly mailboxAddress: string;
}

/** The message being threaded. */
export interface ThreadedMessage {
  readonly id: Id<"msg">;
  readonly direction: "inbound" | "outbound";
  readonly subject: string;
  readonly providerThreadId: string | null;
  /** When it arrived or left. */
  readonly at: number;
  readonly from: string | null;
  readonly to: readonly string[];
  readonly cc: readonly string[];
}

export interface ThreadPlan {
  readonly threadId: Id<"thr">;
  readonly rule: MatchRule;
  readonly contactId: Id<"ct"> | null;
  readonly companyId: Id<"co"> | null;
  readonly queries: readonly ScopedQuery<unknown>[];
}

/**
 * D1 binds at most 100 parameters to a statement (a platform limit, not a
 * policy); a participant row binds seven, so a message with many recipients
 * is inserted a few rows per statement.
 */
const PARTICIPANTS_PER_INSERT = 10;

type Party = readonly [address: string, role: ThreadParticipantRole];

function partiesOf(message: Pick<ThreadedMessage, "from" | "to" | "cc">): Party[] {
  return [
    ...(message.from === null ? [] : [[message.from, "from"] as const]),
    ...message.to.map((address) => [address, "to"] as const),
    ...message.cc.map((address) => [address, "cc"] as const),
  ];
}

function asThreaded(row: MessageRow): ThreadedMessage {
  return {
    id: row.id as Id<"msg">,
    direction: row.direction,
    subject: row.subject,
    providerThreadId: row.providerThreadId,
    at: row.sentAt ?? row.createdAt,
    from: row.fromAddress.toLowerCase(),
    to: row.addresses.to.map((address) => address.toLowerCase()),
    cc: row.addresses.cc.map((address) => address.toLowerCase()),
  };
}

function participantRows(
  scope: ThreadScope,
  threadId: string,
  parties: readonly Party[],
  known: ReadonlySet<string>,
): ScopedQuery<unknown>[] {
  const seen = new Set([...known, scope.mailboxAddress]);
  const rows = parties.flatMap(([address, role]) => {
    if (seen.has(address)) return [];
    seen.add(address);
    return [{ threadId, mailboxId: scope.mailboxId, address, role }];
  });
  const queries: ScopedQuery<unknown>[] = [];
  for (let at = 0; at < rows.length; at += PARTICIPANTS_PER_INSERT)
    queries.push(
      scope.workspace.insert(threadParticipants, rows.slice(at, at + PARTICIPANTS_PER_INSERT)),
    );
  return queries;
}

const latest = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.max(a, b);

/** A thread opened by `origin`, which `message` may join at once. */
function openThread(
  scope: ThreadScope,
  origin: ThreadedMessage,
  message: ThreadedMessage,
  rule: MatchRule,
  known: KnownParty | null,
): ThreadPlan {
  const threadId = newId("thr");
  const inbound = [origin, message].filter((each) => each.direction === "inbound");
  const thread = scope.workspace.insert(threads, {
    id: threadId,
    mailboxId: scope.mailboxId,
    originMessageId: origin.id,
    startedBy: origin.direction === "outbound" ? "us" : "them",
    subject: origin.subject,
    subjectKey: subjectKeyOf(origin.subject),
    providerThreadId: origin.providerThreadId ?? message.providerThreadId,
    contactId: known?.contactId ?? null,
    companyId: known?.companyId ?? null,
    lastMessageAt: Math.max(origin.at, message.at),
    lastInboundAt: inbound.reduce<number | null>((at, each) => latest(at, each.at), null),
  });
  const parties = [...partiesOf(origin), ...(origin.id === message.id ? [] : partiesOf(message))];
  return {
    threadId,
    rule,
    contactId: known?.contactId ?? null,
    companyId: known?.companyId ?? null,
    queries: [thread, ...participantRows(scope, threadId, parties, new Set())],
  };
}

async function joinThread(
  scope: ThreadScope,
  thread: ThreadRow,
  message: ThreadedMessage,
  rule: MatchRule,
): Promise<ThreadPlan> {
  const known = await participantsOf(scope.workspace, thread.id);
  const update = scope.workspace.update(
    threads,
    {
      lastMessageAt: Math.max(thread.lastMessageAt, message.at),
      lastInboundAt:
        message.direction === "inbound"
          ? latest(thread.lastInboundAt, message.at)
          : thread.lastInboundAt,
      providerThreadId: thread.providerThreadId ?? message.providerThreadId,
    },
    eq(threads.id, thread.id),
  );
  return {
    threadId: thread.id as Id<"thr">,
    rule,
    contactId: thread.contactId as Id<"ct"> | null,
    companyId: thread.companyId as Id<"co"> | null,
    queries: [update, ...participantRows(scope, thread.id, partiesOf(message), known)],
  };
}

/**
 * The writes that put `message` in the thread `match` found, in a thread
 * opened by the stored message it referenced, or (no match) in a new thread
 * it opens itself, linked to `known`'s contact and company.
 */
export async function planThread(
  scope: ThreadScope,
  message: ThreadedMessage,
  match: ThreadMatch | null,
  known: KnownParty | null,
): Promise<ThreadPlan> {
  if (match === null) return openThread(scope, message, message, "new_thread", known);
  if (match.kind === "thread") return joinThread(scope, match.thread, message, match.rule);
  const plan = openThread(scope, asThreaded(match.origin), message, match.rule, known);
  const assign = scope.workspace.update(
    messages,
    { threadId: plan.threadId },
    and(eq(messages.id, match.origin.id), isNull(messages.threadId)),
  );
  return { ...plan, queries: [...plan.queries, assign] };
}
