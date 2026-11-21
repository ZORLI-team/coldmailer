/**
 * What the inbox's handlers add to their batch for one message: the thread's
 * row and counters (`reindexThread`) and the message's search document,
 * whose subject, sender, recipients and cleaned body the migration's trigger
 * puts in the FTS5 index and then clears from the row (AC-F028-3).
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  eq,
  inboxSearchDocuments,
  messages,
  threads,
  type ScopedRepository,
  type ScopedQuery,
} from "@ce/db";
import { TRIAGE_ERRORS } from "../triage/errors.ts";
import { readStored, type BlobReader } from "../triage/read.ts";
import { reindexThread, type IndexTarget } from "./counters.ts";

/** The cleaned text of a stored message; empty when it has no raw copy or cannot be parsed. */
async function bodyOf(blobs: BlobReader, rawKey: string | null): Promise<string> {
  if (rawKey === null) return "";
  try {
    return (await readStored(blobs, rawKey)).text;
  } catch (error) {
    if (error instanceof AppError && error.code === TRIAGE_ERRORS.unreadable.code) return "";
    throw error;
  }
}

/** The statements that index one message of a thread, or none when the message is gone. */
export async function indexMessage(
  repository: ScopedRepository,
  blobs: BlobReader,
  target: IndexTarget & { messageId: Id<"msg"> },
): Promise<ScopedQuery<unknown>[]> {
  const [[message], [thread]] = await Promise.all([
    repository.select(messages, { where: eq(messages.id, target.messageId), limit: 1 }),
    repository.select(threads, { where: eq(threads.id, target.threadId), limit: 1 }),
  ]);
  if (message === undefined || thread === undefined) return [];
  const recipients = [...message.addresses.to, ...message.addresses.cc];
  return [
    ...reindexThread(repository, target, { subject: thread.subject, at: thread.lastMessageAt }),
    repository.insert(
      inboxSearchDocuments,
      {
        messageId: message.id,
        threadId: target.threadId,
        mailboxId: target.mailboxId,
        subject: message.subject,
        sender: message.fromAddress.toLowerCase(),
        recipients: recipients.join(" ").toLowerCase(),
        body: await bodyOf(blobs, message.rawKey),
      },
      { ignoreConflicts: true },
    ),
  ];
}

/** The statements that bring a thread's row up to date after its label changed. */
export async function indexLabel(
  repository: ScopedRepository,
  target: IndexTarget,
): Promise<ScopedQuery<unknown>[]> {
  const [thread] = await repository.select(threads, {
    where: eq(threads.id, target.threadId),
    limit: 1,
  });
  if (thread === undefined) return [];
  return reindexThread(repository, target, { subject: thread.subject, at: thread.lastMessageAt });
}
