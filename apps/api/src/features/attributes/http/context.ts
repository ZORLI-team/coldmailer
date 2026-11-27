/**
 * The attribute routes' context for one request (CR-127), and who may do
 * what (docs/permissions.md): everyone who may see the workspace's records
 * reads attributes and their values (`resources.read`); defining them is a
 * settings change (`settings.update`, Owners and Admins); setting a value
 * on a company or contact is an account change (`threads.label`, as
 * CR-124's account memory), and on a member too, but only on yourself
 * unless you also hold `settings.update`.
 */
import { AppError } from "@ce/core/errors";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { holdsPermission } from "../../../http/registry.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { ATTRIBUTE_ERRORS } from "../errors.ts";
import type { AttributeContext } from "../store.ts";

export const RESOURCES_READ = "resources.read";
export const ATTRIBUTES_DEFINE = "settings.update";
export const ATTRIBUTES_SET = "threads.label";

/** What `me` stands for on the member value routes. */
export const ME = "me";

export async function attributesOf(c: Context<AppEnv>) {
  const { workspaceId, userId } = await signedInUser(c);
  const runtime = createEventRuntime(c.env);
  const context: AttributeContext = {
    db: runtime.db,
    workspaceId,
    actor: userId,
    now: runtime.now,
  };
  return { context, userId, repository: runtime.db.forWorkspace(workspaceId) };
}

/** The record a value route names: `me` is the caller, as a member. */
export function entityOf(target: string, entityId: string, userId: string): string {
  return target === "member" && entityId === ME ? userId : entityId;
}

/** Refuses a change to another member's attributes unless the caller holds `settings.update`. */
export async function mayChange(
  c: Context<AppEnv>,
  target: string,
  entityId: string,
  userId: string,
): Promise<void> {
  if (target !== "member" || entityId === userId) return;
  if (!(await holdsPermission(c, ATTRIBUTES_DEFINE))) throw new AppError(ATTRIBUTE_ERRORS.notYours);
}
