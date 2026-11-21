/**
 * What a member may do in a workspace, worked out as the SDK's
 * `permissions.check` does (`resolvePermissions` in `@buildbase/sdk` 1.2),
 * for the organisation's own permission keys (ours, listed in
 * docs/permissions.md by T-015):
 *
 * 1. the workspace's creator holds every key the organisation defines;
 * 2. else the member's role: the workspace's own map for that role when it
 *    has one, else the organisation's map;
 * 3. someone who is not a member holds nothing.
 *
 * BuildBase's platform keys (`workspace:*`) are left out: BuildBase enforces
 * those itself.
 */
import type { BuildBaseMembers, BuildBaseOrgSettings, BuildBaseWorkspace } from "./http.ts";

const PLATFORM_PREFIX = "workspace:";

export interface MemberAccess {
  /** The member's role, or null when they are not a member. */
  role: string | null;
  isOwner: boolean;
  /** Our permission keys the member holds, sorted. */
  permissions: string[];
}

export interface AccessInput {
  userId: string;
  workspace: BuildBaseWorkspace;
  members: BuildBaseMembers;
  settings: BuildBaseOrgSettings;
}

function ours(keys: Iterable<string>): string[] {
  return [...new Set(keys)].filter((key) => !key.startsWith(PLATFORM_PREFIX)).sort();
}

/** Every key the organisation defines: the console's catalogue and every role map. */
function catalogue(workspace: BuildBaseWorkspace, settings: BuildBaseOrgSettings): string[] {
  const keys: string[] = [];
  for (const entry of settings.workspace?.customPermissions ?? []) keys.push(entry.key);
  for (const map of [workspace.permissions, settings.workspace?.permissions])
    for (const list of Object.values(map ?? {})) keys.push(...list);
  return ours(keys);
}

export function resolveAccess(input: AccessInput): MemberAccess {
  const { userId, workspace, members, settings } = input;
  const role = members.find((member) => member.user === userId)?.role ?? null;
  const isOwner = workspace.createdBy === userId;
  if (isOwner) return { role, isOwner, permissions: catalogue(workspace, settings) };
  if (role === null) return { role, isOwner, permissions: [] };
  const granted = workspace.permissions?.[role] ?? settings.workspace?.permissions?.[role] ?? [];
  return { role, isOwner, permissions: ours(granted) };
}

export const NO_ACCESS: MemberAccess = Object.freeze({
  role: null,
  isOwner: false,
  permissions: [],
});
