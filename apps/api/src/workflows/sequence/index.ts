/**
 * SequenceWorkflow (F-032): one instance per enrolment, its id the
 * enrolment's id, started by `enrol` with the request's API origin and
 * correlation id (AC-F006-1, CR-049). Each check is a durable step that
 * reads the enrolment and may send its next step through `send()`; between
 * checks it waits for the enrolment's wake event (a reply, bounce or
 * unsubscribe, forwarded by the sequence handlers) with the step delay or
 * send window as the timeout (AC-F032-2). Exported from `src/index.ts` and
 * bound as SEQUENCE_WORKFLOW in wrangler.jsonc.
 */
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import { MS_PER_SECOND } from "@ce/core/time";
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { loggerFor } from "../../events/runtime.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import { runtimeOn, type SequenceBindings } from "../../features/sequences/deps.ts";
import { checkEnrollment, type CheckResult } from "../../features/sequences/engine.ts";
import {
  sequenceRunParamsSchema,
  WAKE_EVENT,
  type SequenceRunParams,
} from "../../features/sequences/runs.ts";
import { runSequence, type SequenceRunOutcome, type StepRunner } from "./run.ts";

const [FIRST_RETRY_SECONDS = 1] = RETRY_DELAYS_SECONDS;

/** A check that throws (D1 or a binding unavailable) is retried by the Workflow. */
const CHECK_CONFIG = {
  retries: {
    limit: RETRY_DELAYS_SECONDS.length,
    delay: FIRST_RETRY_SECONDS * MS_PER_SECOND,
    backoff: "exponential" as const,
  },
};

/** One check of the enrolment, on the Worker's bindings. */
export async function checkOn(
  env: SequenceBindings,
  params: SequenceRunParams,
  count: number,
): Promise<CheckResult> {
  // Loaded on first use: send imports the coordinator, which the handler registry loads too.
  const { currentBaseUrl, send, sendContextFor } = await import("../../features/send/index.ts");
  const overrides = coordinatorOverrides();
  const runtime = runtimeOn(env);
  const sendContext = sendContextFor(
    { ...env, MASTER_KEY: overrides.masterKey ?? env.MASTER_KEY },
    {
      baseUrl: currentBaseUrl(env.API_BASE_URL, params.baseUrl),
      correlationId: params.correlationId,
      runtime: {
        ...overrides.runtime,
        ...(overrides.now === undefined ? {} : { now: overrides.now }),
      },
    },
  );
  return await checkEnrollment(
    {
      runtime,
      logger: loggerFor(runtime, params.correlationId, {
        feature: "sequences",
        enrollmentId: params.enrollmentId,
      }),
      send: (message) => send(sendContext, message),
      correlationId: params.correlationId,
    },
    { workspaceId: params.workspaceId, enrollmentId: params.enrollmentId },
    count,
  );
}

/** Workflow steps as the loop's runner. */
export function workflowRunner(step: WorkflowStep): StepRunner {
  return {
    check: (name, run) => step.do(name, CHECK_CONFIG, run),
    async wait(name, ms) {
      // A wait that times out rejects; either way the next check reads the enrolment again.
      await step.waitForEvent(name, { type: WAKE_EVENT, timeout: ms }).then(
        () => "woken" as const,
        () => "timed_out" as const,
      );
    },
  };
}

export class SequenceWorkflow extends WorkflowEntrypoint<SequenceBindings, SequenceRunParams> {
  override async run(
    event: Readonly<WorkflowEvent<SequenceRunParams>>,
    step: WorkflowStep,
  ): Promise<SequenceRunOutcome> {
    const params = parseWith(sequenceRunParamsSchema, event.payload, {
      source: "sequence workflow params",
    });
    return await runSequence(workflowRunner(step), (count) => checkOn(this.env, params, count));
  }
}
