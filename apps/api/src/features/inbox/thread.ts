/**
 * One thread with its messages, for the inbox's reading pane. Content is
 * returned only after `authorizeContentRead` (CR-028): 404 when the member
 * may not know the mailbox exists, 403 for an admin who may see only that a
 * private mailbox exists, and an audited read when the workspace lets admins
 * read private mailboxes. Message text is read from R2 (the newest text of
 * each message, quotes and signatures cut), never kept in D1.
 */
import { INBOX_PAGE_SIZE } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { and, desc, eq, inArray, inboxThreads, messages, triageResults, type Row } from "@ce/db";
import { authorizeContentRead } from "../../platform/ownership/index.ts";
import { readStored, type BlobReader } from "../triage/read.ts";
import type { InboxThreadRow, ReadContext } from "./list.ts";

export interface ThreadMessage {
  readonly row: Row<typeof messages>;
  /** The newest text of the message; null when its raw copy is not stored or cannot be read. */
  readonly text: string | null;
}

export interface ThreadView {
  readonly thread: InboxThreadRow;
  readonly messages: readonly ThreadMessage[];
  readonly triage: Row<typeof triageResults> | null;
}

/** The thread's index row, after checking the member may read its mailbox's content. */
export async function readableThread(
  context: ReadContext,
  threadId: string,
): Promise<InboxThreadRow> {
  const repository = context.db.forWorkspace(context.viewer.workspaceId);
  const [thread] = await repository.select(inboxThreads, {
    where: eq(inboxThreads.threadId, threadId),
    limit: 1,
  });
  if (thread === undefined)
    throw new AppError(CORE_ERRORS.notFound, { details: { resourceType: "thread", threadId } });
  await authorizeContentRead(context.db, {
    viewer: context.viewer,
    resource: { resourceType: "mailbox", resourceId: thread.mailboxId },
    correlationId: context.correlationId,
  });
  return thread;
}

async function textOf(blobs: BlobReader, rawKey: string | null): Promise<string | null> {
  if (rawKey === null) return null;
  try {
    return (await readStored(blobs, rawKey)).text;
  } catch {
    return null;
  }
}

/** The thread, its newest INBOX_PAGE_SIZE messages (oldest first) and its newest triage label. */
export async function readThread(
  context: ReadContext,
  blobs: BlobReader,
  threadId: string,
): Promise<ThreadView> {
  const thread = await readableThread(context, threadId);
  const repository = context.db.forWorkspace(context.viewer.workspaceId);
  const [rows, [triage]] = await context.db.batch([
    repository.select(messages, {
      where: and(
        eq(messages.threadId, thread.threadId),
        inArray(messages.status, ["sent", "received"]),
      ),
      orderBy: [desc(messages.sentAt), desc(messages.createdAt)],
      limit: INBOX_PAGE_SIZE,
    }),
    repository.select(triageResults, {
      where: eq(triageResults.threadId, thread.threadId),
      orderBy: [desc(triageResults.createdAt), desc(triageResults.messageId)],
      limit: 1,
    }),
  ]);
  const ordered = [...rows].reverse();
  const texts = await Promise.all(ordered.map((row) => textOf(blobs, row.rawKey)));
  return {
    thread,
    messages: ordered.map((row, at) => ({ row, text: texts[at] ?? null })),
    triage: triage ?? null,
  };
}
