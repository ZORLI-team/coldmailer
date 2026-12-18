/**
 * What the sequence engine's handlers and Workflow run with outside a
 * request: the Worker's bindings (`cloudflare:workers`), an event runtime on
 * the coordinators' test overrides (the tests' clock and queues), and the
 * Workflows of the `SEQUENCE_WORKFLOW` binding. Tests pass their own.
 */
import type { Logger } from "@ce/core/logger";
import type { WorkerBindings } from "../../config/env.ts";
import { createEventRuntime, type EventRuntime } from "../../events/runtime.ts";
import type { CoordinatorBindings } from "../../objects/mailbox-coordinator/client.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import { workflowRuns, type SequenceRunParams, type SequenceRuns } from "./runs.ts";

export type SequenceBindings = WorkerBindings &
  CoordinatorBindings & {
    MASTER_KEY?: string;
    API_BASE_URL?: string;
    SEQUENCE_WORKFLOW: Workflow<SequenceRunParams>;
  };

export interface SequenceDeps {
  runtime(): Promise<EventRuntime>;
  runs(logger: Logger): Promise<SequenceRuns>;
}

export async function workerBindings(): Promise<SequenceBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

/** The event runtime on `env`, with the coordinators' overrides (clock, queues, log sink). */
export function runtimeOn(env: WorkerBindings): EventRuntime {
  const overrides = coordinatorOverrides();
  return createEventRuntime(env, {
    ...overrides.runtime,
    ...(overrides.now === undefined ? {} : { now: overrides.now }),
  });
}

export const workerDeps: SequenceDeps = Object.freeze({
  runtime: async () => runtimeOn(await workerBindings()),
  runs: async (logger: Logger) => workflowRuns((await workerBindings()).SEQUENCE_WORKFLOW, logger),
});
