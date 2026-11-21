/**
 * The visibility resolver (AC-F013-1): what a member may see of a resource,
 * from its scope, its owner and the member's standing in the workspace.
 *
 * | Scope    | Owner   | Admin                                   | Other member |
 * | -------- | ------- | --------------------------------------- | ------------ |
 * | instance | full    | full                                    | full         |
 * | shared   | full    | full                                    | full         |
 * | personal | full    | private content: metadata, or audited   | nothing      |
 * |          |         | when the workspace allows; else nothing |              |
 *
 * `metadata` is existence, health and counts, never text; `audited` lets an
 * admin read a private mailbox's content, and every such read is audited
 * (AC-F013-4). A workspace resource is seen only from its own workspace.
 */
import type { Id } from "@ce/core/ids";
import type { ResourceScope, ResourceState } from "@ce/db";
import { resourceTypeOf } from "./resource-types.ts";

export type Access = "full" | "metadata" | "audited";

export interface Viewer {
  readonly workspaceId: Id<"ws">;
  /** The member's BuildBase user id. */
  readonly userId: string;
  /** Holds `ownership.manage` (Owners and Admins). */
  readonly isAdmin: boolean;
  /** The workspace's `private_mailboxes` setting lets admins read private content. */
  readonly adminsReadPrivateContent: boolean;
}

export interface ScopedResource {
  readonly workspaceId: string | null;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly ownerId: string | null;
  readonly scope: ResourceScope;
  readonly state: ResourceState;
}

/** What `viewer` may see of `resource`; null when they may not know it exists. */
export function accessTo(resource: ScopedResource, viewer: Viewer): Access | null {
  if (resource.scope === "instance") return resource.workspaceId === null ? "full" : null;
  if (resource.workspaceId !== viewer.workspaceId) return null;
  if (resource.scope === "shared") return "full";
  if (resource.ownerId === viewer.userId) return "full";
  if (viewer.isAdmin && resourceTypeOf(resource.resourceType).privateContent)
    return viewer.adminsReadPrivateContent ? "audited" : "metadata";
  return null;
}

export interface VisibleResource extends ScopedResource {
  readonly access: Access;
}

/** The resources `viewer` may see, with what they may see of each. */
export function visibleTo(resources: readonly ScopedResource[], viewer: Viewer): VisibleResource[] {
  return resources.flatMap((resource) => {
    const access = accessTo(resource, viewer);
    return access === null ? [] : [{ ...resource, access }];
  });
}
