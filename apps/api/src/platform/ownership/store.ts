/**
 * The ownership table's reads and writes (F-013), always through the scoped
 * repository: a workspace's rows with `forWorkspace`, instance resources
 * (workspace_id null) with `forInstance`.
 */
import { RESOURCES_PAGE_SIZE } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  or,
  resourceScopes,
  type Database,
  type ResourceScope,
  type Row,
  type ScopedQuery,
  type SelectOptions,
} from "@ce/db";
import { OWNERSHIP_ERRORS } from "./errors.ts";
import { assertScopeAllowed, resourceTypeOf, type ResourceType } from "./resource-types.ts";
import type { ResourceRef } from "./usage.ts";
import { visibleTo, type Viewer, type VisibleResource } from "./visibility.ts";

export type ResourceRow = Row<typeof resourceScopes>;
type Filter = SelectOptions["where"];

export interface Claim extends ResourceRef {
  /** The owner's BuildBase user id; null only for an instance resource. */
  readonly ownerId: string | null;
  readonly scope: ResourceScope;
}

/**
 * The query that records a new resource's owner and scope, for the feature
 * that creates the resource to add to its own batch. An instance resource is
 * recorded with `workspaceId` null; every other scope needs a workspace.
 */
export function claimResource(
  db: Database,
  workspaceId: Id<"ws"> | null,
  claim: Claim,
): ScopedQuery<ResourceRow[]> {
  const type = resourceTypeOf(claim.resourceType);
  assertScopeAllowed(type, claim.scope);
  const instance = claim.scope === "instance";
  if (instance !== (workspaceId === null) || (!instance && claim.ownerId === null))
    throw new AppError(OWNERSHIP_ERRORS.scopeNotAllowed, {
      details: { type: type.key, scope: claim.scope, workspace: workspaceId !== null },
    });
  const repository = workspaceId === null ? db.forInstance() : db.forWorkspace(workspaceId);
  return repository.insert(resourceScopes, {
    resourceType: type.key,
    resourceId: claim.resourceId,
    ownerId: claim.ownerId,
    scope: claim.scope,
  });
}

export const byResource = (ref: ResourceRef): Filter =>
  and(
    eq(resourceScopes.resourceType, ref.resourceType),
    eq(resourceScopes.resourceId, ref.resourceId),
  );

/** The workspace's row for a resource, or null. */
export async function findResource(
  db: Database,
  workspaceId: Id<"ws">,
  ref: ResourceRef,
): Promise<ResourceRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(resourceScopes, {
    where: byResource(ref),
    limit: 1,
  });
  return row ?? null;
}

/** The rows of one kind `viewer` might see (the resolver decides), after `after`. */
function candidates(viewer: Viewer, type: ResourceType, after: string | null): Filter {
  const mine = eq(resourceScopes.ownerId, viewer.userId);
  const everyone = inArray(resourceScopes.scope, ["shared", "instance"]);
  const reach = viewer.isAdmin && type.privateContent ? undefined : or(everyone, mine);
  return and(
    eq(resourceScopes.resourceType, type.key),
    after === null ? undefined : gt(resourceScopes.resourceId, after),
    reach,
  );
}

export interface ResourcePage {
  items: VisibleResource[];
  /** The `after` of the next page; null on the last. */
  next: string | null;
}

/**
 * One page of the resources of a kind that `viewer` may see: the workspace's
 * and the instance's, by id, RESOURCES_PAGE_SIZE at a time (AC-F013-1).
 */
/** The two queries behind a page of visible resources: the workspace's and the instance's. */
export function visibleQueries(
  db: Database,
  viewer: Viewer,
  typeKey: string,
  after: string | null,
) {
  const options = {
    where: candidates(viewer, resourceTypeOf(typeKey), after),
    orderBy: [asc(resourceScopes.resourceId)],
    limit: RESOURCES_PAGE_SIZE + 1,
  };
  return [
    db.forWorkspace(viewer.workspaceId).select(resourceScopes, options),
    db.forInstance().select(resourceScopes, options),
  ] as const;
}

/** Ids compared as SQLite compares text, so the merged page keeps the keyset order. */
const byId = (left: ResourceRow, right: ResourceRow) =>
  left.resourceId < right.resourceId ? -1 : left.resourceId > right.resourceId ? 1 : 0;

/**
 * One page of the resources of a kind that `viewer` may see: the workspace's
 * and the instance's, by id, RESOURCES_PAGE_SIZE at a time (AC-F013-1).
 */
export async function visibleResources(
  db: Database,
  viewer: Viewer,
  typeKey: string,
  after: string | null,
): Promise<ResourcePage> {
  const [own, instance] = await db.batch(visibleQueries(db, viewer, typeKey, after));
  const merged = [...own, ...instance].sort(byId);
  const page = merged.slice(0, RESOURCES_PAGE_SIZE);
  const last = page.at(-1);
  return {
    items: visibleTo(page, viewer),
    next: merged.length > RESOURCES_PAGE_SIZE && last !== undefined ? last.resourceId : null,
  };
}

export function awaitingTransferQuery(db: Database, workspaceId: Id<"ws">, after: string | null) {
  return db.forWorkspace(workspaceId).select(resourceScopes, {
    where: and(
      eq(resourceScopes.state, "awaiting_transfer"),
      after === null ? undefined : gt(resourceScopes.resourceId, after),
    ),
    orderBy: [asc(resourceScopes.resourceId)],
    limit: RESOURCES_PAGE_SIZE + 1,
  });
}

/** One page of the workspace's items waiting for an admin to pick their new owner. */
export async function awaitingTransfer(
  db: Database,
  workspaceId: Id<"ws">,
  after: string | null,
): Promise<{ items: ResourceRow[]; next: string | null }> {
  const rows = await awaitingTransferQuery(db, workspaceId, after);
  const items = rows.slice(0, RESOURCES_PAGE_SIZE);
  const last = items.at(-1);
  return {
    items,
    next: rows.length > RESOURCES_PAGE_SIZE && last !== undefined ? last.resourceId : null,
  };
}

/** True when `userId` left the workspace with items still waiting for a new owner. */
export async function hasItemsAwaitingTransfer(
  db: Database,
  workspaceId: Id<"ws">,
  userId: string,
): Promise<boolean> {
  const [row] = await db.forWorkspace(workspaceId).select(resourceScopes, {
    where: and(eq(resourceScopes.ownerId, userId), eq(resourceScopes.state, "awaiting_transfer")),
    limit: 1,
  });
  return row !== undefined;
}

/** The resource's row in the workspace, or else among the instance's; null when neither has it. */
export async function lookUpResource(
  db: Database,
  workspaceId: Id<"ws">,
  ref: ResourceRef,
): Promise<ResourceRow | null> {
  const options = { where: byResource(ref), limit: 1 };
  const [[own], [instance]] = await db.batch([
    db.forWorkspace(workspaceId).select(resourceScopes, options),
    db.forInstance().select(resourceScopes, options),
  ]);
  return own ?? instance ?? null;
}
