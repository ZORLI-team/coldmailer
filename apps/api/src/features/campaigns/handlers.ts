/**
 * The campaigns' event handlers (F-042), registered in
 * `src/events/handlers/index.ts`: `campaign.launched` and
 * `campaign.resumed` wake every running or waiting enrolment of the
 * campaign's sequence, whose Workflows waited while it was a draft or
 * paused (AC-F042-4). Waking is idempotent: a Workflow reads its enrolment
 * again and goes on from where it was.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { enrollments, eq } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { workerDeps, type SequenceDeps } from "../sequences/deps.ts";
import { wakeAll, workspaceOf } from "../sequences/handlers.ts";
import { changeEach } from "../sequences/transitions.ts";

export const CAMPAIGN_HANDLERS = Object.freeze({ enrollmentsWoken: "campaigns.enrollments_woken" });

const payloadSchema = z.object({ campaignId: idSchema("cmp"), sequenceId: idSchema("seq") });

export function enrollmentWaker(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: CAMPAIGN_HANDLERS.enrollmentsWoken,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { sequenceId } = parseWith(payloadSchema, event.payload, {
        source: `${event.type} payload`,
      });
      const runtime = await deps.runtime();
      const live = await changeEach(
        runtime,
        workspaceOf(event),
        eq(enrollments.sequenceId, sequenceId),
        (row) => Promise.resolve(row),
      );
      await wakeAll(deps, context, live);
    },
  } satisfies EventHandler);
}
