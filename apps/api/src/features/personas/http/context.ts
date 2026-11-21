/**
 * The persona routes' context for one request: the signed-in member, the
 * event runtime (database and clock), and the request's correlation id.
 * Reading needs `resources.read`; creating and editing need `offers.update`,
 * the key for "Edit offers and personas" (docs/REFERENCE.md, Visibility).
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";

export const RESOURCES_READ = "resources.read";
export const PERSONAS_UPDATE = "offers.update";

export async function personasOf(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  const runtime = createEventRuntime(c.env);
  return { member, runtime, db: runtime.db };
}
