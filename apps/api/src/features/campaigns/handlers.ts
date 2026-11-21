/**
 * The campaigns' event handlers (F-042), registered in
 * `src/events/handlers/index.ts`: `campaign.launched` and
 * `campaign.resumed` wake every running or waiting enrolment of the
 * campaign's sequence, whose Workflows waited while it was a draft or
 * paused (AC-F042-4). Waking is idempotent: a Workflow reads its enrolment
 * again and goes on from where it was. `campaign.archived` (T-080) stops
 * every running or held enrolment of the campaign's sequence as stopped by
 * the person who archived it, releases any claim an enrolment made while
 * the archive committed, and wakes the stopped ones' Workflows so they end;
 * a redelivery finds nothing left to stop.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { companyClaims, enrollments, eq } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { workerDeps, type SequenceDeps } from "../sequences/deps.ts";
import { wakeAll, workspaceOf } from "../sequences/handlers.ts";
import { changeEach, stopEnrollment, type ChangeContext } from "../sequences/transitions.ts";

export const CAMPAIGN_HANDLERS = Object.freeze({
  enrollmentsWoken: "campaigns.enrollments_woken",
  enrollmentsStopped: "campaigns.enrollments_stopped",
});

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

export function enrollmentsStopper(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: CAMPAIGN_HANDLERS.enrollmentsStopped,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { campaignId, sequenceId } = parseWith(payloadSchema, event.payload, {
        source: `${event.type} payload`,
      });
      const runtime = await deps.runtime();
      const workspaceId = workspaceOf(event);
      const change: ChangeContext = {
        runtime,
        logger: context.logger,
        cause: { correlationId: event.correlationId, causationId: event.id, actor: event.actor },
      };
      const stopped = await changeEach(
        runtime,
        workspaceId,
        eq(enrollments.sequenceId, sequenceId),
        (row) => stopEnrollment(change, row, "stopped_by_person"),
      );
      const workspace = runtime.db.forWorkspace(workspaceId);
      await runtime.db.batch([
        workspace.delete(companyClaims, eq(companyClaims.campaignId, campaignId)),
      ]);
      await wakeAll(deps, context, stopped);
    },
  } satisfies EventHandler);
}
