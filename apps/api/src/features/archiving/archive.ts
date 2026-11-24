/**
 * Archiving and restoring an item (CR-123, FLOW-9). Archiving sets its
 * `archived_at`, so lists leave it out unless asked (`?archived=true`); the
 * item itself is kept whole and still opens by its id, and restoring clears
 * the time again. An item in use is refused with `archive.in_use` (409),
 * naming why. Each change commits with an audit entry (`<kind>.archived` or
 * `<kind>.restored`) and `item.archived` or `item.restored`. Archiving what
 * is already archived, or restoring what is not, changes nothing.
 */
import { AppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { auditLog, eq } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { ARCHIVE_ERRORS } from "./errors.ts";
import { KINDS, notFound, type ArchivableKind, type Member } from "./kinds.ts";

export interface ArchiveContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly correlationId: string;
  readonly member: Member;
}

export interface ArchiveState {
  readonly kind: ArchivableKind;
  readonly id: string;
  readonly archivedAt: number | null;
}

async function currentArchivedAt(
  context: ArchiveContext,
  kind: ArchivableKind,
  id: string,
): Promise<number | null> {
  const { db } = context.runtime;
  const definition = KINDS[kind];
  await definition.assertVisible?.(db, context.member, id);
  const [row] = await db
    .forWorkspace(context.member.workspaceId)
    .select(definition.table, { where: eq(definition.table.id, id), limit: 1 });
  if (row === undefined) notFound(kind);
  return row.archivedAt;
}

/** Archives (`archive: true`) or restores the item; answers its state afterwards. */
export async function setArchived(
  context: ArchiveContext,
  kind: ArchivableKind,
  id: string,
  archive: boolean,
): Promise<ArchiveState> {
  const { runtime, member } = context;
  const was = await currentArchivedAt(context, kind, id);
  if ((was !== null) === archive) return { kind, id, archivedAt: was };
  const definition = KINDS[kind];
  if (archive) {
    const reason = await definition.inUse(runtime.db, member.workspaceId, id);
    if (reason !== null) throw new AppError(ARCHIVE_ERRORS.inUse, { details: { kind, reason } });
  }
  const archivedAt = archive ? runtime.now() : null;
  const action = archive ? "archived" : "restored";
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const uow = workspace
    .unitOfWork()
    .add(workspace.update(definition.table, { archivedAt }, eq(definition.table.id, id)))
    .add(
      workspace.insert(auditLog, {
        actor: member.userId,
        action: `${kind}.${action}`,
        subject: `${kind}:${id}`,
        before: { archivedAt: was },
        after: { archivedAt },
        correlationId: context.correlationId,
      }),
    );
  const event = createEvent(
    getEvent(`item.${action}`, 1),
    {
      workspaceId: member.workspaceId,
      subject: `${kind}:${id}`,
      actor: member.userId,
      correlationId: context.correlationId,
      causationId: null,
      payload: { kind, itemId: id },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  await commitAndDispatch(runtime, uow, [event], context.logger);
  context.logger.info(`item ${action}`, { kind, id });
  return { kind, id, archivedAt };
}
