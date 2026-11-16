/**
 * The reply check before every step (AC-F032-3, AC-F032-5): has a message
 * from outside been stored, since replies were last accounted for, in the
 * thread of this enrolment or of any enrolment of the same contact or
 * company? It reads the stored messages themselves, so a reply holds the
 * next step even before its `message.received` handler or triage has run.
 */
import type { Id } from "@ce/core/ids";
import { and, asc, eq, gt, inArray, messages, threads, type Database } from "@ce/db";
import { relatedFirstMessages, workspaceOf, type EnrollmentRow } from "./store.ts";

export interface StoredReply {
  readonly messageId: Id<"msg">;
  readonly storedAt: number;
}

export async function newReplyFor(db: Database, row: EnrollmentRow): Promise<StoredReply | null> {
  const origins = await relatedFirstMessages(db, row);
  if (origins.length === 0) return null;
  const workspace = db.forWorkspace(workspaceOf(row));
  const opened = await workspace.select(threads, {
    where: inArray(threads.originMessageId, origins),
  });
  if (opened.length === 0) return null;
  const [reply] = await workspace.select(messages, {
    where: and(
      inArray(
        messages.threadId,
        opened.map((thread) => thread.id),
      ),
      eq(messages.direction, "inbound"),
      gt(messages.createdAt, row.repliesSeenAt),
    ),
    orderBy: [asc(messages.createdAt)],
    limit: 1,
  });
  return reply === undefined
    ? null
    : { messageId: reply.id as Id<"msg">, storedAt: reply.createdAt };
}
