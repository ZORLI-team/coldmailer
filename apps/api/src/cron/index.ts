/**
 * Cron Triggers (docs/ARCHITECTURE.md, Schedules). Each schedule in
 * apps/api/wrangler.jsonc `triggers.crons` maps to its jobs here; a job is an
 * entry point, so it starts a new correlation id (AC-F006-1).
 */
import { OUTBOX_SWEEP_SECONDS } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import type { WorkerBindings } from "../config/env.ts";
import {
  createEventRuntime,
  loggerFor,
  type EventRuntime,
  type EventRuntimeOverrides,
} from "../events/runtime.ts";
import { sweepOutbox } from "./outbox-sweep.ts";

const SECONDS_PER_MINUTE = 60;

/** The cron expression that runs every `seconds` (a whole number of minutes). */
export function cronEvery(seconds: number): string {
  const minutes = Math.max(Math.round(seconds / SECONDS_PER_MINUTE), 1);
  return minutes === 1 ? "* * * * *" : `*/${String(minutes)} * * * *`;
}

export type CronJob = (runtime: EventRuntime, logger: Logger) => Promise<unknown>;

/** Schedule to jobs. Every key must be in `triggers.crons` of wrangler.jsonc. */
export const CRON_JOBS: Readonly<Record<string, Readonly<Record<string, CronJob>>>> = Object.freeze(
  {
    [cronEvery(OUTBOX_SWEEP_SECONDS)]: { outbox_sweep: sweepOutbox },
  },
);

/** Runs the jobs of one schedule; one failing job does not stop the others, and fails the run. */
export async function runCron(runtime: EventRuntime, cron: string): Promise<void> {
  const logger = loggerFor(runtime, runtime.newId("cor"), { cron });
  const failures: unknown[] = [];
  for (const [name, job] of Object.entries(CRON_JOBS[cron] ?? {})) {
    try {
      await job(runtime, logger.child({ job: name }));
    } catch (error) {
      const { code, kind } = toAppError(error);
      logger.error("cron job failed", { job: name, code, kind });
      failures.push(error);
    }
  }
  if (failures.length > 0) throw toAppError(failures[0]);
}

/** The Worker's `scheduled()` handler. */
export async function handleScheduled(
  controller: Pick<ScheduledController, "cron">,
  env: WorkerBindings,
  overrides: EventRuntimeOverrides = {},
): Promise<void> {
  await runCron(createEventRuntime(env, overrides), controller.cron);
}
