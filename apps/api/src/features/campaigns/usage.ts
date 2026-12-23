/**
 * What a campaign uses (AC-F013-2; CR-068): un-sharing a persona, an offer
 * or a mailbox is refused while a campaign targets the persona, sells the
 * offer or has the mailbox in its pool. An archived campaign sends nothing
 * and its pool can no longer be edited, so it does not hold a mailbox
 * (CR-157). Defined with `resourceUsage.define`
 * from the route registry.
 */
import { CAMPAIGNS_PAGE_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { and, campaignMailboxes, campaigns, eq, inArray, ne, type Database } from "@ce/db";
import type { ResourceRef, UsageCheck } from "../../platform/ownership/index.ts";

export const campaignUsage: UsageCheck = Object.freeze({
  name: "campaigns",
  async usersOf(db: Database, workspaceId: Id<"ws">, resource: ResourceRef) {
    const workspace = db.forWorkspace(workspaceId);
    const page = { limit: CAMPAIGNS_PAGE_SIZE };
    switch (resource.resourceType) {
      case "persona":
        return (
          await workspace.select(campaigns, {
            where: eq(campaigns.personaId, resource.resourceId),
            ...page,
          })
        ).map((row) => row.id);
      case "offer":
        return (
          await workspace.select(campaigns, {
            where: eq(campaigns.offerId, resource.resourceId),
            ...page,
          })
        ).map((row) => row.id);
      case "mailbox":
        return (
          await workspace.select(campaignMailboxes, {
            where: and(
              eq(campaignMailboxes.mailboxId, resource.resourceId),
              inArray(
                campaignMailboxes.campaignId,
                workspace.values(campaigns, campaigns.id, ne(campaigns.status, "archived")),
              ),
            ),
            ...page,
          })
        ).map((row) => row.campaignId);
      default:
        return [];
    }
  },
});
