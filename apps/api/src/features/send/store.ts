/**
 * The `messages` rows of outgoing mail, always through the scoped
 * repository. A message is claimed (`sending`) before the provider is asked:
 * the first attempt inserts the row, whose idempotency key is unique in the
 * workspace, and a retry after a failure moves the row from `failed` back to
 * `sending` only if nobody else did first. Either way exactly one caller
 * goes on to the provider (AC-F024-1).
 */
import type { EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { CORE_ERRORS, isAppError } from "@ce/core/errors";
import { and, eq, messages, type Database, type Row } from "@ce/db";
import { commitAndDispatch, dispatchCommitted } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { parseEvent } from "@ce/core/events";

export type MessageRow = Row<typeof messages>;

/** The workspace's message sent (or being sent) under this idempotency key, or null. */
export async function findByKey(
  db: Database,
  workspaceId: Id<"ws">,
  idempotencyKey: string,
): Promise<MessageRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(messages, {
    where: and(eq(messages.direction, "outbound"), eq(messages.idempotencyKey, idempotencyKey)),
    limit: 1,
  });
  return row ?? null;
}

export async function findMessage(
  db: Database,
  workspaceId: Id<"ws">,
  messageId: Id<"msg">,
): Promise<MessageRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(messages, {
    where: eq(messages.id, messageId),
    limit: 1,
  });
  return row ?? null;
}

/** The fields of a claimed message that the request decides. */
export interface ClaimFields {
  readonly mailboxId: Id<"mbx">;
  readonly purpose: "cold" | "reply";
  readonly idempotencyKey: string;
  readonly rfcMessageId: string;
  readonly inReplyTo: string | null;
  readonly references: string[];
  readonly threadId: Id<"thr"> | null;
  readonly templateId: Id<"tpl"> | null;
  readonly subject: string;
  readonly fromAddress: string;
  readonly addresses: { to: string[]; cc: string[] };
  readonly requestedBy: string;
}

export interface Committer {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
}

function isConflict(error: unknown): boolean {
  return isAppError(error) && error.code === CORE_ERRORS.conflict.code;
}

/**
 * Claims a new message (`sending`, attempt 1) with its `send.requested`
 * event in one batch; false when another request claimed the key first.
 */
export async function claimNew(
  { runtime, logger }: Committer,
  workspaceId: Id<"ws">,
  id: Id<"msg">,
  fields: ClaimFields,
  event: EventInput,
): Promise<boolean> {
  const uow = runtime.db.forWorkspace(workspaceId).unitOfWork();
  uow.add(
    runtime.db.forWorkspace(workspaceId).insert(messages, {
      ...fields,
      id,
      direction: "outbound",
      status: "sending",
      attempts: 1,
      providerMessageId: null,
      providerThreadId: null,
      rawKey: null,
      sentAt: null,
      failureCode: null,
    }),
  );
  try {
    await commitAndDispatch(runtime, uow, [event], logger);
    return true;
  } catch (error) {
    if (isConflict(error)) return false;
    throw error;
  }
}

/**
 * Claims a failed message for its next attempt, keeping its Message-ID;
 * false when another request claimed it first (its `send.requested` still
 * records that this attempt was asked for).
 */
export async function claimRetry(
  { runtime, logger }: Committer,
  failed: MessageRow,
  fields: ClaimFields,
  event: EventInput,
): Promise<boolean> {
  const workspaceId = failed.workspaceId as Id<"ws">;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const uow = workspace.unitOfWork();
  uow.add(
    workspace.update(
      messages,
      {
        ...fields,
        rfcMessageId: failed.rfcMessageId,
        status: "sending",
        attempts: failed.attempts + 1,
      },
      and(
        eq(messages.id, failed.id),
        eq(messages.status, "failed"),
        eq(messages.attempts, failed.attempts),
      ),
    ),
  );
  uow.emit(event);
  const [claimed] = await uow.commit();
  await dispatchCommitted(runtime, [parseEvent(event)], logger);
  return Array.isArray(claimed) && claimed.length === 1;
}

/** Records the outcome of an attempt (`sent` or `failed`) with its event, in one batch. */
export async function settle(
  { runtime, logger }: Committer,
  row: { workspaceId: Id<"ws">; id: Id<"msg"> },
  changes: Partial<
    Pick<
      MessageRow,
      "status" | "providerMessageId" | "providerThreadId" | "rawKey" | "sentAt" | "failureCode"
    >
  >,
  event: EventInput,
): Promise<void> {
  const workspace = runtime.db.forWorkspace(row.workspaceId);
  const uow = workspace.unitOfWork();
  uow.add(workspace.update(messages, changes, eq(messages.id, row.id)));
  await commitAndDispatch(runtime, uow, [event], logger);
}
