/**
 * Results' handlers for the enrolment and review events (F-043, CR-059,
 * CR-076): `enrollment.started` records what the enrolment's rates are
 * grouped by; `angle.approved` adds the approved angle to it and counts the
 * first email toward its writer's unedited share. Both are idempotent: the
 * rows are keyed by enrolment and by contact and run, and the runtime
 * records each event once per handler (CL-EVENT-03).
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { eq, resultDrafts } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { countQueries } from "./counts.ts";
import { approvedAngle, enrollmentFacts } from "./enrollment-facts.ts";
import { dayOf } from "./keys.ts";

export const RESULT_HANDLERS = Object.freeze({
  enrollmentRecorded: "results.enrollment_recorded",
  angleCounted: "results.angle_counted",
  sendCounted: "results.send_counted",
  replyCounted: "results.reply_counted",
  bounceCounted: "results.bounce_counted",
  unsubscribeCounted: "results.unsubscribe_counted",
  meetingCounted: "results.meeting_counted",
  meetingUncounted: "results.meeting_uncounted",
});

const startedSchema = z.object({ enrollmentId: idSchema("enr") });
const approvedSchema = z.object({
  contactId: idSchema("ct"),
  runId: idSchema("cor"),
  edited: z.boolean(),
  enrollmentId: idSchema("enr"),
});

export function enrollmentRecorder(): EventHandler {
  return Object.freeze({
    name: RESULT_HANDLERS.enrollmentRecorded,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { enrollmentId } = parseWith(startedSchema, event.payload, {
        source: "enrollment.started payload",
      });
      const found = await enrollmentFacts(context.repository, enrollmentId);
      for (const query of found?.queries ?? []) context.add(query);
    },
  } satisfies EventHandler);
}

export function angleCounter(): EventHandler {
  return Object.freeze({
    name: RESULT_HANDLERS.angleCounted,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(approvedSchema, event.payload, {
        source: "angle.approved payload",
      });
      const workspace = context.repository;
      const found = await enrollmentFacts(workspace, payload.enrollmentId);
      for (const query of found?.queries ?? []) context.add(query);
      const angle = await approvedAngle(workspace, payload.enrollmentId);
      const key = `${payload.contactId}:${payload.runId}`;
      const counted = await workspace.select(resultDrafts, {
        where: eq(resultDrafts.key, key),
        limit: 1,
      });
      if (angle?.angleModel == null || counted.length > 0) return;
      const campaignId = found?.facts.campaignId ?? null;
      context.add(
        workspace.insert(resultDrafts, {
          key,
          kind: "first_email",
          modelKey: angle.angleModel,
          edited: payload.edited,
          threadId: null,
          enrollmentId: payload.enrollmentId,
          mailboxId: null,
          campaignId,
          at: event.occurredAt,
        }),
      );
      const queries = countQueries(
        workspace,
        { day: dayOf(event.occurredAt), campaignId },
        [{ dimension: "model", key: `first_email:${angle.angleModel}` }],
        { drafts: 1, unedited: payload.edited ? 0 : 1 },
      );
      for (const query of queries) context.add(query);
    },
  } satisfies EventHandler);
}
