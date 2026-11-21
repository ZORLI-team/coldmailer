/**
 * Reacts to `member.role_changed` (AC-F013-3): a member who left has
 * everything they own set to wait for a new owner, in the same batch as the
 * handler's mark in processed_events, so a redelivery changes nothing more.
 * A member who comes back before an admin transferred their items takes them
 * back (mailboxes still await reconnection). Version 1 has no departures.
 */
import { getEvent, type EventEnvelope } from "@ce/core/events";
import { parseWith } from "@ce/core/validation";
import { auditLog } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { departureOf, handOver } from "./transfers.ts";

export const DEPARTURES_HANDLER = "ownership.member_departures";

const MEMBER_ROLE_CHANGED_V2 = getEvent("member.role_changed", 2);

const SYSTEM_ACTOR = "system";

/** The fields this handler reads; the catalog's schema checks the whole payload first. */
const departureFields = z.object({
  userId: z.string().min(1),
  change: z.enum(["joined", "left", "role_changed"]),
});

function audit(context: HandlerContext, event: EventEnvelope, action: string, userId: string) {
  context.add(
    context.repository.insert(auditLog, {
      actor: SYSTEM_ACTOR,
      action,
      subject: `member:${userId}`,
      before: null,
      after: null,
      correlationId: event.correlationId,
    }),
  );
}

export function memberDepartures(): EventHandler {
  return Object.freeze({
    name: DEPARTURES_HANDLER,
    handle(event: EventEnvelope, context: HandlerContext) {
      if (event.version !== MEMBER_ROLE_CHANGED_V2.version || event.workspaceId === null) return;
      const source = { source: "member.role_changed payload" };
      const payload = parseWith(MEMBER_ROLE_CHANGED_V2.schema, event.payload, source);
      const { userId, change } = parseWith(departureFields, payload, source);
      if (change === "left") {
        context.add(departureOf(context.repository, userId));
        audit(context, event, "ownership.awaiting_transfer", userId);
      } else if (change === "joined") {
        for (const query of handOver(context.repository, userId, userId)) context.add(query);
      }
    },
  } satisfies EventHandler);
}
