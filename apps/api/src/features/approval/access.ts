/**
 * Who may approve a draft (AC-F030-1; docs/REFERENCE.md, Approval and the
 * permission table): in a private mailbox only its owner; in a shared one
 * its owner, the thread's assignee when they send from shared mailboxes
 * (`mailboxes.send_shared`, CR-139), and admins and reviewers, who hold
 * `drafts.approve_shared`. Every route
 * that changes a draft first needs `drafts.approve` (every role holds it,
 * so a member approves the drafts of their own mailboxes). Editing,
 * rewriting, undoing and discarding follow the same rule.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { and, eq, resourceScopes, threads, type Database, type ScopedRepository } from "@ce/db";
import { accessTo, type Viewer } from "../../platform/ownership/index.ts";
import { APPROVAL_ERRORS } from "./errors.ts";

export const DRAFTS_APPROVE = "drafts.approve" as const;
export const DRAFTS_APPROVE_SHARED = "drafts.approve_shared" as const;
export const MAILBOXES_SEND_SHARED = "mailboxes.send_shared" as const;

export interface Approver {
  readonly viewer: Viewer;
  /** Holds `drafts.approve_shared` (Owners, Admins and Reviewers). */
  readonly approvesShared: boolean;
  /** Holds `mailboxes.send_shared`: approves the shared threads assigned to them (CR-139). */
  readonly sendsShared?: boolean;
}

export interface MailboxOwnership {
  readonly ownerId: string | null;
  readonly scope: "personal" | "shared" | "instance";
}

/**
 * True when `approver` may approve the drafts of a mailbox owned and shared
 * so, in a thread assigned to `assignee`.
 */
export function mayApprove(
  mailbox: MailboxOwnership,
  approver: Approver,
  assignee: string | null = null,
): boolean {
  if (mailbox.ownerId !== null && mailbox.ownerId === approver.viewer.userId) return true;
  if (mailbox.scope !== "shared") return false;
  if (approver.approvesShared) return true;
  return approver.sendsShared === true && assignee === approver.viewer.userId;
}

/** The thread's assignee, or null for nobody (or no such thread). */
export async function assigneeOf(
  repository: ScopedRepository,
  threadId: string,
): Promise<string | null> {
  const [row] = await repository.select(threads, { where: eq(threads.id, threadId), limit: 1 });
  return row?.assignedTo ?? null;
}

/** The mailbox's owner and scope, or null when it is not recorded. */
export async function ownershipOf(
  repository: ScopedRepository,
  mailboxId: string,
): Promise<(MailboxOwnership & { workspaceId: string | null }) | null> {
  const [row] = await repository.select(resourceScopes, {
    where: and(
      eq(resourceScopes.resourceType, "mailbox"),
      eq(resourceScopes.resourceId, mailboxId),
    ),
    limit: 1,
  });
  return row === undefined
    ? null
    : { ownerId: row.ownerId, scope: row.scope, workspaceId: row.workspaceId };
}

/**
 * Refuses unless `approver` may act on the drafts of `mailboxId`, in
 * `threadId`: 404 when they may not know the mailbox exists, 403 when they
 * may only see it.
 */
export async function authorizeApproval(
  db: Database,
  approver: Approver,
  mailboxId: string,
  threadId: string,
): Promise<MailboxOwnership> {
  const { viewer } = approver;
  const repository = db.forWorkspace(viewer.workspaceId);
  const mailbox = await ownershipOf(repository, mailboxId);
  const visible =
    mailbox === null
      ? null
      : accessTo(
          { ...mailbox, resourceType: "mailbox", resourceId: mailboxId, state: "active" },
          viewer,
        );
  if (mailbox === null || visible === null)
    throw new AppError(CORE_ERRORS.notFound, { details: { resourceType: "mailbox" } });
  if (!mayApprove(mailbox, approver, await assigneeOf(repository, threadId)))
    throw new AppError(APPROVAL_ERRORS.notAllowed, { details: { mailboxId } });
  return mailbox;
}
