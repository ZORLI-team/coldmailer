/**
 * Private mailbox content (AC-F013-4). Admins see that a private mailbox
 * exists, its health and its counts, never its text, unless the workspace's
 * `private_mailboxes` setting lets them; then each read is audited. Features
 * that return mailbox content (the inbox, T-034) ask `authorizeContentRead`
 * before every read.
 */
import { PRIVATE_READ_AUDIT_MINUTES } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { MS_PER_MINUTE } from "@ce/core/time";
import { and, auditLog, eq, gte, type Database } from "@ce/db";
import { z } from "zod";
import { defineSettingsSection } from "../settings/index.ts";
import { lookUpResource } from "./store.ts";
import type { ResourceRef } from "./usage.ts";
import { accessTo, type Access, type Viewer } from "./visibility.ts";

export const privateMailboxesSection = defineSettingsSection({
  key: "private_mailboxes",
  scope: "workspace",
  description:
    "Whether workspace admins may read the content of members' private mailboxes; every such read is audited.",
  schema: z.strictObject({ adminsCanReadContent: z.boolean() }),
  defaults: { adminsCanReadContent: false },
});

export interface ContentRead {
  readonly viewer: Viewer;
  readonly resource: ResourceRef;
  readonly correlationId: Id<"cor">;
  /**
   * A list page showing snippets (the inbox, refreshed often): audited once
   * per mailbox and admin in PRIVATE_READ_AUDIT_MINUTES. Opening a thread or
   * a draft is audited every time.
   */
  readonly listing?: { readonly now: number };
}

const PRIVATE_READ = "private_content.read";

/** Whether this admin's read of this resource was audited within PRIVATE_READ_AUDIT_MINUTES. */
async function auditedLately(db: Database, read: ContentRead): Promise<boolean> {
  const { viewer, resource } = read;
  const since = (read.listing?.now ?? 0) - PRIVATE_READ_AUDIT_MINUTES * MS_PER_MINUTE;
  const [row] = await db.forWorkspace(viewer.workspaceId).select(auditLog, {
    where: and(
      gte(auditLog.createdAt, since),
      eq(auditLog.actor, viewer.userId),
      eq(auditLog.action, PRIVATE_READ),
      eq(auditLog.subject, `${resource.resourceType}:${resource.resourceId}`),
    ),
    limit: 1,
  });
  return row !== undefined;
}

/**
 * Lets `viewer` read the resource's content, or refuses: 404 when they may
 * not know it exists, 403 when they may see only its metadata. An admin's
 * read of a private mailbox is audited in the same call; a listing only
 * once per mailbox and admin in PRIVATE_READ_AUDIT_MINUTES, since every inbox
 * refresh added a row (CR-123, PERF-8).
 */
export async function authorizeContentRead(db: Database, read: ContentRead): Promise<Access> {
  const { viewer, resource, correlationId } = read;
  const row = await lookUpResource(db, viewer.workspaceId, resource);
  const access = row === null ? null : accessTo(row, viewer);
  if (access === null) throw new AppError(CORE_ERRORS.notFound, { details: { ...resource } });
  if (access === "metadata")
    throw new AppError(CORE_ERRORS.forbidden, { details: { reason: "private_content" } });
  if (access === "audited" && !(read.listing !== undefined && (await auditedLately(db, read))))
    await db.batch([
      db.forWorkspace(viewer.workspaceId).insert(auditLog, {
        actor: viewer.userId,
        action: PRIVATE_READ,
        subject: `${resource.resourceType}:${resource.resourceId}`,
        before: null,
        after: null,
        correlationId,
      }),
    ]);
  return access;
}
