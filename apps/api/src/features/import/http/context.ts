/**
 * The import routes' context for one request: the signed-in member and the
 * event runtime (database, clock and ids). Reading companies needs
 * `resources.read`; importing needs `campaigns.launch` (filling the
 * prospect list is part of running campaigns: Owners, Admins and Members,
 * not Reviewers).
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";

export const RESOURCES_READ = "resources.read";
export const IMPORT_PROSPECTS = "campaigns.launch";

export async function importsOf(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  const runtime = createEventRuntime(c.env);
  return { member, runtime, db: runtime.db };
}
