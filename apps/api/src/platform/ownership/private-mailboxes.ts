/**
 * Private mailbox content (AC-F013-4). Admins see that a private mailbox
 * exists, its health and its counts, never its text, unless the workspace's
 * `private_mailboxes` setting lets them; then each read is audited. Features
 * that return mailbox content (the inbox, T-034) ask `authorizeContentRead`
 * before every read.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { auditLog, type Database } from "@ce/db";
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
}

/**
 * Lets `viewer` read the resource's content, or refuses: 404 when they may
 * not know it exists, 403 when they may see only its metadata. An admin's
 * read of a private mailbox is audited in the same call.
 */
export async function authorizeContentRead(db: Database, read: ContentRead): Promise<Access> {
  const { viewer, resource, correlationId } = read;
  const row = await lookUpResource(db, viewer.workspaceId, resource);
  const access = row === null ? null : accessTo(row, viewer);
  if (access === null) throw new AppError(CORE_ERRORS.notFound, { details: { ...resource } });
  if (access === "metadata")
    throw new AppError(CORE_ERRORS.forbidden, { details: { reason: "private_content" } });
  if (access === "audited")
    await db.batch([
      db.forWorkspace(viewer.workspaceId).insert(auditLog, {
        actor: viewer.userId,
        action: "private_content.read",
        subject: `${resource.resourceType}:${resource.resourceId}`,
        before: null,
        after: null,
        correlationId,
      }),
    ]);
  return access;
}
