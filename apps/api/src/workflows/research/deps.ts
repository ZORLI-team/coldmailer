/**
 * What research runs with outside a request: the Worker's bindings, an
 * event runtime and logger on the tests' overrides, the R2 page cache, the
 * Worker's own `fetch` and its `BROWSER` binding when it has one (only the
 * deployed `staging` Worker does; T-045), and the model runner
 * (`createModelRunner(modelsContextFor(env))`, CL-AI-01). Tests replace the
 * clock, the vault key, the `fetch` (a fake web) and Browser Run.
 */
import type { Logger } from "@ce/core/logger";
import type { WorkerBindings } from "../../config/env.ts";
import { createEventRuntime, loggerFor, type EventRuntime } from "../../events/runtime.ts";
import {
  createModelRunner,
  modelsContextFor,
  type ModelRunner,
} from "../../features/models/index.ts";
import type { PageFetch } from "../../features/offers/index.ts";
import { r2PageCache } from "./fetch/cache.ts";
import type { SiteReader } from "./fetch/fetcher.ts";
import { researchOverrides } from "./overrides.ts";
import type { ResearchRunParams } from "./params.ts";
import { workflowResearchRuns, type ResearchRuns } from "./runs.ts";

export type ResearchBindings = WorkerBindings & {
  MASTER_KEY?: string;
  RESEARCH_WORKFLOW: Workflow<ResearchRunParams>;
  BROWSER?: BrowserRun;
};

export interface ResearchContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly site: SiteReader;
  readonly runner: ModelRunner;
}

const workerFetch: PageFetch = (input, init) => fetch(input, init);

/** The event runtime on `env`, with the tests' overrides (clock, queues, log sink). */
export function researchRuntimeOn(env: WorkerBindings): EventRuntime {
  const overrides = researchOverrides();
  return createEventRuntime(env, {
    ...overrides.runtime,
    ...(overrides.now === undefined ? {} : { now: overrides.now }),
    ...(overrides.logSink === undefined ? {} : { logSink: overrides.logSink }),
  });
}

/** What one run's steps use, on the Worker's bindings. */
export function researchContextOn(
  env: ResearchBindings,
  params: ResearchRunParams,
): ResearchContext {
  const overrides = researchOverrides();
  const runtime = researchRuntimeOn(env);
  const logger = loggerFor(runtime, params.correlationId, {
    feature: "research",
    companyId: params.companyId,
    runId: params.runId,
  });
  const models = modelsContextFor(
    { ...env, MASTER_KEY: overrides.masterKey ?? env.MASTER_KEY },
    { correlationId: params.correlationId, now: runtime.now, logger },
  );
  const browser = overrides.browser === undefined ? (env.BROWSER ?? null) : overrides.browser;
  return Object.freeze({
    runtime,
    logger,
    site: {
      fetchPage: overrides.fetch ?? workerFetch,
      browser,
      cache: r2PageCache(env.BLOBS, runtime.now),
    },
    runner: createModelRunner(models),
  });
}

export async function workerBindings(): Promise<ResearchBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

/** The runs on the Worker's `RESEARCH_WORKFLOW` binding. */
export async function workerResearchRuns(logger: Logger): Promise<ResearchRuns> {
  return workflowResearchRuns((await workerBindings()).RESEARCH_WORKFLOW, logger);
}
