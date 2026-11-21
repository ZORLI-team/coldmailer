/**
 * Sharing (AC-F013-2): the owner changes a resource's scope between personal
 * and shared. The row changes in place: nothing is copied, and the resource
 * keeps its id. Un-sharing is refused while anything uses the resource (a
 * campaign), and each change is audited.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, auditLog, eq, resourceScopes, type Database } from "@ce/db";
import { OWNERSHIP_ERRORS } from "./errors.ts";
import { assertScopeAllowed, resourceTypeOf } from "./resource-types.ts";
import { byResource, findResource, type ResourceRow } from "./store.ts";
import { assertUnused, resourceUsage, type ResourceRef, type UsageChecks } from "./usage.ts";
import { accessTo, type Viewer } from "./visibility.ts";

export type ShareScope = "personal" | "shared";

export interface ScopeChange {
  readonly viewer: Viewer;
  readonly resource: ResourceRef;
  readonly scope: ShareScope;
  readonly correlationId: Id<"cor">;
}

export interface SharingOptions {
  usage?: UsageChecks;
}

/** Changes the resource's scope; answers the row as it is afterwards. */
export async function changeScope(
  db: Database,
  change: ScopeChange,
  options: SharingOptions = {},
): Promise<ResourceRow> {
  const { viewer, resource, scope } = change;
  const type = resourceTypeOf(resource.resourceType);
  const row = await findResource(db, viewer.workspaceId, resource);
  // Someone who may not see the resource is not told it exists.
  if (row === null || accessTo(row, viewer) === null)
    throw new AppError(CORE_ERRORS.notFound, { details: { ...resource } });
  if (row.ownerId !== viewer.userId)
    throw new AppError(OWNERSHIP_ERRORS.notOwner, { details: { ...resource } });
  assertScopeAllowed(type, scope);
  if (row.scope === scope) return row;
  if (scope === "personal")
    await assertUnused(options.usage ?? resourceUsage, db, viewer.workspaceId, resource);

  const workspace = db.forWorkspace(viewer.workspaceId);
  const [updated] = await db.batch([
    workspace.update(
      resourceScopes,
      { scope },
      and(byResource(resource), eq(resourceScopes.scope, row.scope)),
    ),
    workspace.insert(auditLog, {
      actor: viewer.userId,
      action: scope === "shared" ? "resource.shared" : "resource.unshared",
      subject: `${resource.resourceType}:${resource.resourceId}`,
      before: { scope: row.scope },
      after: { scope },
      correlationId: change.correlationId,
    }),
  ]);
  const [after] = updated;
  // Another change got there first: the caller reloads and tries again.
  if (after === undefined) throw new AppError(CORE_ERRORS.conflict, { details: { ...resource } });
  return after;
}
