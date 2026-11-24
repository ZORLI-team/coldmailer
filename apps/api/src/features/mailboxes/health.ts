/**
 * `mailbox.health_changed` (CR-123, PERF-6): the mailbox's row keeps the
 * coordinator's latest health, written in the same batch as the event's
 * processed mark, so listing mailboxes reads it from D1 instead of waking
 * every coordinator. A mailbox without one yet (never changed) is still
 * asked (`list.ts`).
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { eq, mailboxes } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";

export const HEALTH_RECORDER = "mailboxes.health_recorded";

/** The part of the event's payload read here (the catalog checks the whole of it). */
const payloadSchema = z.object({
  mailboxId: idSchema("mbx"),
  health: z.enum(["healthy", "degraded", "reconnect_needed", "stopped"]),
});

export function healthRecorder(): EventHandler {
  return Object.freeze({
    name: HEALTH_RECORDER,
    handle(event: EventEnvelope, context: HandlerContext) {
      const { mailboxId, health } = parseWith(payloadSchema, event.payload, {
        source: "mailbox.health_changed payload",
      });
      context.add(context.repository.update(mailboxes, { health }, eq(mailboxes.id, mailboxId)));
      return Promise.resolve();
    },
  } satisfies EventHandler);
}
