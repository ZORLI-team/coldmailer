/**
 * Counting bounces (CR-163), on `bounce.detected`: a hard bounce of a
 * sequence step counts once for its enrolment, toward the step and mailbox
 * that sent it, on the day the enrolment's first email went, as its replies
 * do (CR-139). A soft bounce may still arrive, so it is not counted, nor is
 * one of an email no sequence sent.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { eq, messages, resultEnrollments } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { countQueries } from "./counts.ts";
import { enrollmentFacts } from "./enrollment-facts.ts";
import { RESULT_HANDLERS } from "./enrollment-handlers.ts";
import { groupsOf } from "./groups.ts";
import { dayOf, stepOf } from "./keys.ts";

const bounceSchema = z.object({
  bouncedMessageId: idSchema("msg"),
  kind: z.enum(["hard", "soft"]),
});

export function bounceCounter(): EventHandler {
  return Object.freeze({
    name: RESULT_HANDLERS.bounceCounted,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(bounceSchema, event.payload, {
        source: "bounce.detected payload",
      });
      if (payload.kind !== "hard") return;
      const workspace = context.repository;
      const [message] = await workspace.select(messages, {
        where: eq(messages.id, payload.bouncedMessageId),
        limit: 1,
      });
      const step = stepOf(message?.idempotencyKey ?? null);
      if (message === undefined || step === null) return;
      const found = await enrollmentFacts(workspace, step.enrollmentId);
      if (found === null || found.facts.bounced) return;
      const { facts, queries } = found;
      const counted = countQueries(
        workspace,
        { day: dayOf(facts.firstSentAt ?? event.occurredAt), campaignId: facts.campaignId },
        groupsOf(facts, step.position, message.mailboxId),
        { bounced: 1 },
      );
      for (const query of [
        ...queries,
        workspace.update(
          resultEnrollments,
          {
            bounced: true,
            bouncePosition: step.position,
            bounceMailboxId: message.mailboxId,
            bouncedAt: event.occurredAt,
          },
          eq(resultEnrollments.enrollmentId, facts.enrollmentId),
        ),
        ...counted,
      ])
        context.add(query);
    },
  } satisfies EventHandler);
}
