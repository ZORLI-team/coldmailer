/**
 * The offer routes' context for one request: the signed-in caller, the
 * event runtime (database and clock), and the request's correlation id.
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { firstOffer, soldOffers } from "../store.ts";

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
    /** Whether reply drafts use an offer: a live campaign's, or the one used outside campaigns. */
    usedForDrafts: async () => {
      const [first, sold] = await Promise.all([firstOffer(workspace), soldOffers(workspace)]);
      return (offerId: string) => offerId === first?.id || sold.has(offerId);
    },
  };
}
