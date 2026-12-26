/**
 * Reading a draft for review (F-030): its current version, the newest
 * version that was drafted (for the difference), its newest approval and
 * whether the reader may approve it. Content follows the inbox's rules:
 * `authorizeContentRead` on its mailbox (404 when the reader may not know
 * the mailbox exists, 403 for an admin who may see only that, an audited
 * read when the workspace lets admins read private mailboxes).
 */
import { INBOX_PAGE_SIZE } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { idPattern, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  desc,
  draftVersions,
  drafts,
  eq,
  inArray,
  resourceScopes,
  threads,
  type Database,
} from "@ce/db";
import { authorizeContentRead } from "../../platform/ownership/index.ts";
import { rewriteUnderway } from "../tasks/replies/rewrite.ts";
import { assigneeOf, mayApprove, ownershipOf, type Approver } from "./access.ts";
import {
  draftedVersion,
  findDraft,
  latestApproval,
  versionOf,
  type ApprovalRow,
  type DraftRow,
  type VersionRow,
} from "./store.ts";
import {
  afterValue,
  anyOf,
  defineList,
  readPage,
  type ListRead,
  type Page,
} from "../../http/lists/index.ts";
import { z } from "@hono/zod-openapi";

export interface ReadContext {
  readonly db: Database;
  readonly approver: Approver;
  readonly correlationId: Id<"cor">;
  readonly logger: Logger;
}

export interface DraftView {
  readonly draft: DraftRow;
  readonly current: VersionRow | null;
  readonly drafted: VersionRow | null;
  readonly approval: ApprovalRow | null;
  readonly canApprove: boolean;
  /** What a person asked an agent to change in this version, until it is written. */
  readonly rewriting: { readonly taskId: string; readonly instruction: string } | null;
}

async function authorizeMailbox(
  context: ReadContext,
  mailboxId: string,
  threadId: string,
): Promise<boolean> {
  const { viewer } = context.approver;
  await authorizeContentRead(context.db, {
    viewer,
    resource: { resourceType: "mailbox", resourceId: mailboxId },
    correlationId: context.correlationId,
  });
  const repository = context.db.forWorkspace(viewer.workspaceId);
  const owner = await ownershipOf(repository, mailboxId);
  return (
    owner !== null && mayApprove(owner, context.approver, await assigneeOf(repository, threadId))
  );
}

async function viewOf(context: ReadContext, draft: DraftRow, canApprove: boolean) {
  const repository = context.db.forWorkspace(context.approver.viewer.workspaceId);
  const [current, drafted, approval, rewriting] = await Promise.all([
    versionOf(repository, draft.id, draft.version),
    draftedVersion(repository, draft.id, draft.version),
    latestApproval(repository, draft.id),
    rewriteUnderway(repository, draft),
  ]);
  return { draft, current, drafted, approval, canApprove, rewriting };
}

export async function readDraft(context: ReadContext, draftId: string): Promise<DraftView> {
  const repository = context.db.forWorkspace(context.approver.viewer.workspaceId);
  const draft = await findDraft(repository, draftId);
  return await viewOf(
    context,
    draft,
    await authorizeMailbox(context, draft.mailboxId, draft.threadId),
  );
}

/** The thread's newest draft, or null when it has none or only a holding reply that is over. */
export async function readThreadDraft(
  context: ReadContext,
  threadId: string,
): Promise<DraftView | null> {
  const repository = context.db.forWorkspace(context.approver.viewer.workspaceId);
  const [thread] = await repository.select(threads, { where: eq(threads.id, threadId), limit: 1 });
  if (thread === undefined)
    throw new AppError(CORE_ERRORS.notFound, { details: { resourceType: "thread", threadId } });
  const canApprove = await authorizeMailbox(context, thread.mailboxId, thread.id);
  const [draft] = await repository.select(drafts, {
    where: eq(drafts.threadId, threadId),
    orderBy: [desc(drafts.basisAt), desc(drafts.createdAt)],
    limit: 1,
  });
  // After a holding reply the answer itself is still to be written.
  const over = draft?.status === "sent" || draft?.status === "discarded";
  return draft === undefined || (draft.isHolding && over)
    ? null
    : await viewOf(context, draft, canApprove);
}

/** The drafts waiting for approval, most recently changed first. */
export const WAITING_DRAFTS = defineList({
  sorts: {
    updatedAt: [
      { field: "updatedAt", column: drafts.updatedAt },
      { field: "id", column: drafts.id },
    ],
  },
  defaultSort: "-updatedAt",
  filters: {
    mailboxId: anyOf(
      drafts.mailboxId,
      z.string().regex(idPattern("mbx")),
      "Only drafts that would leave from this mailbox.",
    ),
  },
  countable: true,
  pageSize: INBOX_PAGE_SIZE,
  legacy: afterValue("before", z.coerce.number().int().nonnegative()),
});

/** The drafts waiting in the workspace's shared mailboxes, for admins and reviewers. */
export async function readWaitingShared(
  context: ReadContext,
  read: ListRead<number>,
): Promise<Page<DraftRow, number>> {
  const repository = context.db.forWorkspace(context.approver.viewer.workspaceId);
  const shared = repository.values(
    resourceScopes,
    resourceScopes.resourceId,
    and(eq(resourceScopes.resourceType, "mailbox"), eq(resourceScopes.scope, "shared")),
  );
  return await readPage(
    repository,
    drafts,
    read,
    and(eq(drafts.status, "needs_approval"), inArray(drafts.mailboxId, shared)),
  );
}

/** A draft's versions, newest first. */
export const DRAFT_VERSIONS = defineList({
  sorts: { version: [{ field: "version", column: draftVersions.version }] },
  defaultSort: "-version",
  filters: {},
  pageSize: INBOX_PAGE_SIZE,
  legacy: afterValue("before", z.coerce.number().int().positive()),
});

export async function readVersions(
  context: ReadContext,
  draftId: string,
  read: ListRead<number>,
): Promise<Page<VersionRow, number>> {
  const repository = context.db.forWorkspace(context.approver.viewer.workspaceId);
  const draft = await findDraft(repository, draftId);
  await authorizeMailbox(context, draft.mailboxId, draft.threadId);
  return await readPage(repository, draftVersions, read, eq(draftVersions.draftId, draft.id));
}
