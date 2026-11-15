/**
 * Who is looking, for the visibility resolver: the caller's workspace and
 * BuildBase user id, whether they hold `ownership.manage` (Owners and Admins,
 * asked of BuildBase like any key), and, for an admin, whether the
 * workspace's `private_mailboxes` setting lets them read private content.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import { callerOf } from "../../../http/routes/events/caller.ts";
import { requirePermission } from "../../../http/routes/auth/index.ts";
import { settingsOf } from "../../../http/routes/settings/service.ts";
import type { AppEnv } from "../../../http/types.ts";
import { privateMailboxesSection } from "../private-mailboxes.ts";
import type { Viewer } from "../visibility.ts";

export const OWNERSHIP_MANAGE = "ownership.manage";

async function holds(c: Context<AppEnv>, permission: typeof OWNERSHIP_MANAGE): Promise<boolean> {
  try {
    await requirePermission(c, permission);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === CORE_ERRORS.forbidden.code) return false;
    throw error;
  }
}

/** The signed-in caller; 401 without a session, as every route. */
export async function signedInUser(c: Context<AppEnv>) {
  const caller = await callerOf(c);
  if (caller.userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { workspaceId: caller.workspaceId, userId: caller.userId };
}

export async function viewerOf(c: Context<AppEnv>): Promise<Viewer> {
  const { workspaceId, userId } = await signedInUser(c);
  const isAdmin = await holds(c, OWNERSHIP_MANAGE);
  const adminsReadPrivateContent =
    isAdmin &&
    (await settingsOf(c).forWorkspace(workspaceId).value(privateMailboxesSection))
      .adminsCanReadContent;
  return { workspaceId, userId, isAdmin, adminsReadPrivateContent };
}
