/**
 * Reads of the inbound sync over `messages`, `threads` and
 * `thread_participants`, always through the scoped repository and always
 * within one mailbox, so a private mailbox's threads never take in another
 * mailbox's mail. Each lookup uses an index that starts with the workspace
 * (`messages_workspace_rfc_message_id`, `threads_workspace_mailbox_*`,
 * `thread_participants_workspace_thread_address`).
 */
import type { Id } from "@ce/core/ids";
import {
  and,
  desc,
  eq,
  gte,
  messages,
  threadParticipants,
  threads,
  type Row,
  type ScopedRepository,
  inJsonList,
} from "@ce/db";

export type MessageRow = Row<typeof messages>;
export type ThreadRow = Row<typeof threads>;

/**
 * D1 binds at most 100 parameters to one query (a platform limit, not a
 * policy); lists of ids are looked up in chunks below it, leaving room for
 * the workspace and mailbox filters.
 */
const IDS_PER_QUERY = 90;

function chunks<Item>(items: readonly Item[]): Item[][] {
  const out: Item[][] = [];
  for (let at = 0; at < items.length; at += IDS_PER_QUERY)
    out.push(items.slice(at, at + IDS_PER_QUERY));
  return out;
}

/** The most recently active thread, or null. Sorted here, so lookups use their own index. */
function newest(rows: readonly ThreadRow[]): ThreadRow | null {
  return rows.reduce<ThreadRow | null>(
    (best, row) => (best === null || row.lastMessageAt > best.lastMessageAt ? row : best),
    null,
  );
}

/** The mailbox's stored messages with any of these Message-IDs. */
export async function messagesByRfcIds(
  workspace: ScopedRepository,
  mailboxId: Id<"mbx">,
  rfcMessageIds: readonly string[],
): Promise<MessageRow[]> {
  const unique = [...new Set(rfcMessageIds)];
  const found: MessageRow[] = [];
  for (const ids of chunks(unique))
    found.push(
      ...(await workspace.select(messages, { where: inJsonList(messages.rfcMessageId, ids) })),
    );
  // Filtered here, so the lookup uses messages_workspace_rfc_message_id.
  return found.filter((row) => row.mailboxId === mailboxId);
}

export async function threadById(
  workspace: ScopedRepository,
  threadId: string,
): Promise<ThreadRow | null> {
  const [row] = await workspace.select(threads, {
    where: eq(threads.id, threadId),
    limit: 1,
  });
  return row ?? null;
}

/** The mailbox's newest thread under the provider's thread id (Gmail). */
export async function threadByProviderId(
  workspace: ScopedRepository,
  mailboxId: Id<"mbx">,
  providerThreadId: string,
): Promise<ThreadRow | null> {
  const rows = await workspace.select(threads, {
    where: and(eq(threads.mailboxId, mailboxId), eq(threads.providerThreadId, providerThreadId)),
    limit: IDS_PER_QUERY,
  });
  return newest(rows);
}

/** Whether one of `addresses` takes part in the thread. */
function takesPart(workspace: ScopedRepository, addresses: readonly string[]) {
  return workspace.exists(
    threadParticipants,
    and(
      eq(threadParticipants.threadId, threads.id),
      inJsonList(threadParticipants.address, addresses),
    ),
  );
}

/**
 * The newest email the mailbox sent since `since` in a thread one of
 * `addresses` takes part in (CR-221): what a delivery report is about when
 * it names no Message-ID of ours.
 */
export async function lastSentTo(
  workspace: ScopedRepository,
  mailboxId: Id<"mbx">,
  addresses: readonly string[],
  since: number,
): Promise<MessageRow | null> {
  if (addresses.length === 0) return null;
  const recent = await workspace.select(threads, {
    where: and(
      eq(threads.mailboxId, mailboxId),
      gte(threads.lastMessageAt, since),
      takesPart(workspace, addresses),
    ),
    orderBy: [desc(threads.lastMessageAt)],
    limit: IDS_PER_QUERY,
  });
  const [row] = await workspace.select(messages, {
    where: and(
      inJsonList(
        messages.threadId,
        recent.map((thread) => thread.id),
      ),
      eq(messages.direction, "outbound"),
      eq(messages.status, "sent"),
      gte(messages.sentAt, since),
    ),
    orderBy: [desc(messages.sentAt)],
    limit: 1,
  });
  return row ?? null;
}

/**
 * The mailbox's newest thread with this subject key in which one of
 * `addresses` takes part (the sender, or for mail the mailbox sent, its
 * recipients).
 */
export async function threadBySubject(
  workspace: ScopedRepository,
  mailboxId: Id<"mbx">,
  subjectKey: string,
  addresses: readonly string[],
): Promise<ThreadRow | null> {
  if (subjectKey === "" || addresses.length === 0) return null;
  // Who takes part is asked of the database: one campaign subject can have hundreds of threads.
  const [thread] = await workspace.select(threads, {
    where: and(
      eq(threads.mailboxId, mailboxId),
      eq(threads.subjectKey, subjectKey),
      takesPart(workspace, addresses),
    ),
    orderBy: [desc(threads.lastMessageAt)],
    limit: 1,
  });
  return thread ?? null;
}

/** The addresses already recorded for a thread. */
export async function participantsOf(
  workspace: ScopedRepository,
  threadId: string,
): Promise<Set<string>> {
  const rows = await workspace.select(threadParticipants, {
    where: eq(threadParticipants.threadId, threadId),
  });
  return new Set(rows.map((row) => row.address));
}
