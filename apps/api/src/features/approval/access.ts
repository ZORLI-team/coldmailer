/**
 * Who may approve a draft (AC-F030-1; docs/REFERENCE.md, Approval and the
 * permission table): in a private mailbox only its owner; in a shared one
 * its assignee (threads have no assignee yet, so the mailbox's owner, CR-056),
 * and admins and reviewers, who hold `drafts.approve_shared`. Every route
 * that changes a draft first needs `drafts.approve` (every role holds it,
 * so a member approves the drafts of their own mailboxes). Editing,
 * rewriting, undoing and discarding follow the same rule.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { and, eq, resourceScopes, type Database, type ScopedRepository } from "@ce/db";
import { accessTo, type Viewer } from "../../platform/ownership/index.ts";
import { APPROVAL_ERRORS } from "./errors.ts";

export const DRAFTS_APPROVE = "drafts.approve" as const;
export const DRAFTS_APPROVE_SHARED = "drafts.approve_shared" as const;

export interface Approver {
  readonly viewer: Viewer;
  /** Holds `drafts.approve_shared` (Owners, Admins and Reviewers). */
  readonly approvesShared: boolean;
}

export interface MailboxOwnership {
  readonly ownerId: string | null;
  readonly scope: "personal" | "shared" | "instance";
}

/** True when `approver` may approve the drafts of a mailbox owned and shared so. */
export function mayApprove(mailbox: MailboxOwnership, approver: Approver): boolean {
  if (mailbox.ownerId !== null && mailbox.ownerId === approver.viewer.userId) return true;
  return mailbox.scope === "shared" && approver.approvesShared;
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
 * Refuses unless `approver` may act on the drafts of `mailboxId`: 404 when
 * they may not know the mailbox exists, 403 when they may only see it.
 */
export async function authorizeApproval(
  db: Database,
  approver: Approver,
  mailboxId: string,
): Promise<MailboxOwnership> {
  const { viewer } = approver;
  const mailbox = await ownershipOf(db.forWorkspace(viewer.workspaceId), mailboxId);
  const visible =
    mailbox === null
      ? null
      : accessTo(
          { ...mailbox, resourceType: "mailbox", resourceId: mailboxId, state: "active" },
          viewer,
        );
  if (mailbox === null || visible === null)
    throw new AppError(CORE_ERRORS.notFound, { details: { resourceType: "mailbox" } });
  if (!mayApprove(mailbox, approver))
    throw new AppError(APPROVAL_ERRORS.notAllowed, { details: { mailboxId } });
  return mailbox;
}
