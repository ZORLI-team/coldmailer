/**
 * The offer routes' context for one request: the signed-in caller, the
 * event runtime (database and clock), and the request's correlation id.
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { firstOffer } from "../store.ts";

export const RESOURCES_READ = "resources.read";
export const OFFERS_UPDATE = "offers.update";

export async function offersOf(c: Context<AppEnv>) {
  const { workspaceId, userId } = await signedInUser(c);
  const runtime = createEventRuntime(c.env);
  const workspace = runtime.db.forWorkspace(workspaceId);
  return {
    workspaceId,
    userId,
    runtime,
    db: runtime.db,
    workspace,
    correlationId: c.get("correlationId"),
    /** The id of the offer reply drafts use, or null when there is none. */
    draftsOfferId: async () => (await firstOffer(workspace))?.id ?? null,
  };
}
