/**
 * One thread with its messages, for the inbox's reading pane. Content is
 * returned only after `authorizeContentRead` (CR-028): 404 when the member
 * may not know the mailbox exists, 403 for an admin who may see only that a
 * private mailbox exists, and an audited read when the workspace lets admins
 * read private mailboxes. Message text is read from R2 (each message's own
 * text: quoted history cut, signature and full length kept, CR-139), never kept in D1 or copied
 * anywhere else. Only the first THREAD_RAW_READ_MAX_BYTES of each raw copy
 * are read (the text comes before attachments), THREAD_READ_CONCURRENCY at a
 * time (CR-123, PERF-3).
 */
import {
  INBOX_PAGE_SIZE,
  THREAD_RAW_READ_MAX_BYTES,
  THREAD_READ_CONCURRENCY,
} from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { and, desc, eq, inArray, inboxThreads, messages, triageResults, type Row } from "@ce/db";
import { authorizeContentRead } from "../../platform/ownership/index.ts";
import { readRaw, readShown, type BlobReader } from "../triage/read.ts";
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

/** How a message's text is read from its raw bytes. */
type TextReader = (raw: ArrayBuffer) => Promise<string>;

/** The classifier's reading (`cleanReply`): signature cut, clipped. */
const cleanedText: TextReader = async (raw) => (await readRaw(raw)).text;

async function textOf(
  blobs: BlobReader,
  rawKey: string | null,
  read: TextReader,
): Promise<string | null> {
  if (rawKey === null) return null;
  try {
    const object = await blobs.get(rawKey, {
      range: { offset: 0, length: THREAD_RAW_READ_MAX_BYTES },
    });
    return object === null ? null : await read(await object.arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * Each key's text, THREAD_READ_CONCURRENCY reads at a time, in order: as the
 * classifier reads it unless `read` says otherwise (the reading pane shows
 * more, `readShown`).
 */
export async function textsOf(
  blobs: BlobReader,
  keys: readonly (string | null)[],
  read: TextReader = cleanedText,
) {
  const texts: (string | null)[] = [];
  for (let at = 0; at < keys.length; at += THREAD_READ_CONCURRENCY)
    texts.push(
      ...(await Promise.all(
        keys.slice(at, at + THREAD_READ_CONCURRENCY).map((key) => textOf(blobs, key, read)),
      )),
    );
  return texts;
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
  const texts = await textsOf(
    blobs,
    ordered.map((row) => row.rawKey),
    readShown,
  );
  return {
    thread,
    messages: ordered.map((row, at) => ({ row, text: texts[at] ?? null })),
    triage: triage ?? null,
  };
}
