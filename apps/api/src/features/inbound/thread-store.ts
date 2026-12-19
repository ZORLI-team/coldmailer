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
  eq,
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
  const candidates = (
    await workspace.select(threads, {
      where: and(eq(threads.mailboxId, mailboxId), eq(threads.subjectKey, subjectKey)),
      limit: IDS_PER_QUERY / 2,
    })
  ).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
  if (candidates.length === 0) return null;
  const taking = await workspace.select(threadParticipants, {
    where: and(
      inJsonList(
        threadParticipants.threadId,
        candidates.map((thread) => thread.id),
      ),
      inJsonList(threadParticipants.address, addresses.slice(0, IDS_PER_QUERY / 2)),
    ),
  });
  const ids = new Set(taking.map((participant) => participant.threadId));
  return candidates.find((thread) => ids.has(thread.id)) ?? null;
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
