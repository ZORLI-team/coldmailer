/**
 * The roles an API key may take and what each may do (AC-F048-3): the
 * roles of the workspace's permission maps in BuildBase (the workspace's
 * own map for a role, else the organisation's), each limited to the keys
 * the person making the key holds there, so a key never does more than its
 * maker. The workspace's owner holds every workspace key (as the permission
 * guard lets them, CR-139), so the owner's keys get their role's keys. BuildBase's own `workspace:` keys and the instance's keys are left
 * out. Read with the maker's session, as `permissions.check` reads them.
 */
import type { Context } from "hono";
import { currentSession, facadeFor } from "../../http/routes/auth/current.ts";
import type { AppEnv } from "../../http/types.ts";
import { correlatedFetch } from "../../observability/index.ts";
import {
  BUILDBASE_ERRORS,
  createBuildBaseHttp,
  WORKSPACE_HEADER,
} from "../../platform/buildbase/index.ts";
import { AppError } from "@ce/core/errors";

const PLATFORM_PREFIX = "workspace:";
const INSTANCE_PREFIX = "instance_";

export interface RoleMaps {
  /** The role names, sorted. */
  readonly roles: readonly string[];
  /** What the role may do, within its maker's own permissions; null for a role not defined. */
  grants(role: string): string[] | null;
}

export type RoleSource = (c: Context<AppEnv>) => Promise<RoleMaps>;

/** The role maps limited to `mine` (`all` for the owner), from the workspace's and the organisation's maps. */
export function roleMaps(
  maps: readonly (Record<string, string[]> | undefined)[],
  mine: readonly string[] | "all",
): RoleMaps {
  const merged: Record<string, string[]> = {};
  for (const map of maps) for (const [role, keys] of Object.entries(map ?? {})) merged[role] = keys;
  const held = new Set(mine === "all" ? Object.values(merged).flat() : mine);
  return Object.freeze({
    roles: Object.keys(merged).sort(),
    grants(role: string) {
      const keys = Object.hasOwn(merged, role) ? merged[role] : undefined;
      if (keys === undefined) return null;
      return [...new Set(keys)]
        .filter((key) => !key.startsWith(PLATFORM_PREFIX) && !key.startsWith(INSTANCE_PREFIX))
        .filter((key) => held.has(key))
        .sort();
    },
  });
}

/** The roles as BuildBase defines them, read with the caller's session. */
export const buildBaseRoles: RoleSource = async (c) => {
  const session = await currentSession(c);
  const workspace = c.req.header(WORKSPACE_HEADER)?.trim();
  if (workspace === undefined || workspace === "")
    throw new AppError(BUILDBASE_ERRORS.workspaceRequired);
  const facade = facadeFor(c);
  const http = createBuildBaseHttp(await facade.server(), correlatedFetch(c.get("correlationId")));
  const [found, settings, access] = await Promise.all([
    http.workspace(session.sessionId, workspace),
    http.orgSettings(),
    (await facade.sessions()).access(session, workspace),
  ]);
  return roleMaps(
    [settings.workspace?.permissions, found?.permissions],
    access.isOwner ? "all" : access.permissions,
  );
};

let source: RoleSource = buildBaseRoles;

export const rolesOf: RoleSource = (c) => source(c);

/** Replaces where roles are read; answers the previous source. Tests only. */
export function setRoleSource(next: RoleSource): RoleSource {
  const previous = source;
  source = next;
  return previous;
}
