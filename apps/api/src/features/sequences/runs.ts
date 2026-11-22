/**
 * The enrolments' Workflows (`SequenceWorkflow`, one instance per enrolment,
 * its id the enrolment's id): starting one, and waking one so it reads its
 * enrolment again (a reply, bounce or unsubscribe, AC-F032-2). The row is
 * the truth: a wake that is lost only means the Workflow notices at its next
 * check, before any send.
 */
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import { idSchema } from "@ce/core/ids";

/** The event type a waiting Workflow is woken with. */
export const WAKE_EVENT = "enrollment-changed";

export const sequenceRunParamsSchema = z.strictObject({
  workspaceId: idSchema("ws"),
  enrollmentId: idSchema("enr"),
  /** The origin of the API, for the unsubscribe links of the steps (CR-049). */
  baseUrl: z.url(),
  /** The correlation id of the request that enrolled the contact (AC-F006-1). */
  correlationId: z.string().min(1).max(200),
});
export type SequenceRunParams = z.infer<typeof sequenceRunParamsSchema>;

export interface SequenceRuns {
  start(params: SequenceRunParams): Promise<void>;
  /** Wakes the enrolment's Workflow; one that has finished is left alone. */
  wake(enrollmentId: Id<"enr">): Promise<void>;
}

/** The runs on the Worker's `SEQUENCE_WORKFLOW` binding. */
export function workflowRuns(binding: Workflow<SequenceRunParams>, logger: Logger): SequenceRuns {
  return Object.freeze({
    async start(params: SequenceRunParams) {
      await binding.create({ id: params.enrollmentId, params });
    },
    async wake(enrollmentId: Id<"enr">) {
      try {
        const instance = await binding.get(enrollmentId);
        await instance.sendEvent({ type: WAKE_EVENT, payload: { enrollmentId } });
      } catch (error) {
        // Finished or never started: the row already says what happened.
        const { code } = toAppError(error);
        logger.info("enrollment workflow not woken", { enrollmentId, code });
      }
    },
  });
}
