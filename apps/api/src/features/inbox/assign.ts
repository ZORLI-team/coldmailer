/**
 * A thread's assignee in a shared mailbox (CR-139; docs/REFERENCE.md, Inbox:
 * "One assignee per thread"; AC-F030-1): the member who works the thread,
 * who may then approve its drafts. A member who sends from shared mailboxes
 * (`mailboxes.send_shared`, the route's key) takes a free thread or gives back their own;
 * giving one to someone else, or taking it from them, needs
 * `ownership.manage`. A private mailbox's threads are its owner's and have
 * none. The truth is `threads.assigned_to`; the inbox's row copies it, in the
 * same batch. Of two people who take a free thread at once, one gets it
 * (`inbox.assign_changed`, CR-221). Audited.
 */
import { AppError } from "@ce/core/errors";
import {
  and,
  auditLog,
  eq,
  inboxThreads,
  isNull,
  resourceScopes,
  threads,
  type ScopedRepository,
} from "@ce/db";
import { changed } from "../approval/approve.ts";
import { INBOX_ERRORS } from "./errors.ts";
import type { ReadContext } from "./list.ts";
import { readableThread } from "./thread.ts";

export interface Assignment {
  readonly threadId: string;
  /** The member to assign, or null for nobody. */
  readonly assignee: string | null;
  /** Holds `ownership.manage`: may assign anyone. */
  readonly assignsOthers: boolean;
}

export interface AssignedThread {
  readonly threadId: string;
  readonly assignedTo: string | null;
  readonly assignedAt: number | null;
}

async function scopeOf(repository: ScopedRepository, mailboxId: string) {
  const [row] = await repository.select(resourceScopes, {
    where: and(
      eq(resourceScopes.resourceType, "mailbox"),
      eq(resourceScopes.resourceId, mailboxId),
    ),
    limit: 1,
  });
  return row?.scope ?? null;
}

/** True when the viewer, who sends from shared mailboxes, may move the thread from `current` to `next`. */
export function mayAssign(
  me: string,
  current: string | null,
  next: string | null,
  assignsOthers: boolean,
): boolean {
  if (assignsOthers) return true;
  const mineOrFree = (person: string | null) => person === null || person === me;
  return mineOrFree(current) && mineOrFree(next);
}

export async function assignThread(
  context: ReadContext,
  assignment: Assignment,
): Promise<AssignedThread> {
  const thread = await readableThread(context, assignment.threadId);
  const { db, viewer, correlationId } = context;
  const repository = db.forWorkspace(viewer.workspaceId);
  if ((await scopeOf(repository, thread.mailboxId)) !== "shared")
    throw new AppError(INBOX_ERRORS.notShared, { details: { threadId: thread.threadId } });
  const current = thread.assignedTo;
  if (!mayAssign(viewer.userId, current, assignment.assignee, assignment.assignsOthers))
    throw new AppError(INBOX_ERRORS.assignNotAllowed, { details: { threadId: thread.threadId } });
  const assignedAt = assignment.assignee === null ? null : (context.now?.() ?? Date.now());
  const change = { assignedTo: assignment.assignee };
  // Only while nobody else changed it since it was read; the inbox's row copies whatever stands.
  const claimed = await db.batch([
    repository.update(
      threads,
      { ...change, assignedAt },
      and(
        eq(threads.id, thread.threadId),
        current === null ? isNull(threads.assignedTo) : eq(threads.assignedTo, current),
      ),
    ),
    repository.update(
      inboxThreads,
      {
        assignedTo: repository.first(threads, threads.assignedTo, {
          where: eq(threads.id, thread.threadId),
        }),
      },
      eq(inboxThreads.threadId, thread.threadId),
    ),
  ]);
  if (changed(claimed, 0) === 0)
    throw new AppError(INBOX_ERRORS.assignChanged, { details: { threadId: thread.threadId } });
  await db.batch([
    repository.insert(auditLog, {
      actor: viewer.userId,
      action: "thread.assigned",
      subject: `thread:${thread.threadId}`,
      before: { assignedTo: current },
      after: change,
      correlationId,
    }),
  ]);
  return { threadId: thread.threadId, assignedTo: assignment.assignee, assignedAt };
}
