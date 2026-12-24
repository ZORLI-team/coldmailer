/**
 * The sequence routes' context for one request: the signed-in caller, the
 * event runtime, the request's logger and correlation id, this API's origin
 * (the runtime config's, else the request's: D-024), and the enrolments'
 * Workflows. Tests replace the Workflows with `setSequenceRunsFactory`.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { Context } from "hono";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { runtimeOn, workerDeps } from "../deps.ts";
import type { EnrolContext } from "../enrol.ts";
import type { SequenceRuns } from "../runs.ts";

type RunsFactory = (logger: Logger) => Promise<SequenceRuns>;
let runsFactory: RunsFactory = (logger) => workerDeps.runs(logger);

/** Replaces how routes reach the Workflows; answers the previous factory. Tests only. */
export function setSequenceRunsFactory(next: RunsFactory): RunsFactory {
  const previous = runsFactory;
  runsFactory = next;
  return previous;
}

export function apiBaseOf(c: Context<AppEnv>): string {
  const config = c.get("runtimeConfig");
  return config.ok ? config.config.apiBaseUrl : new URL(c.req.url).origin;
}

export async function sequencesOf(c: Context<AppEnv>) {
  const { workspaceId, userId } = await signedInUser(c);
  const logger = c.get("logger");
  return {
    workspaceId,
    userId,
    runtime: runtimeOn(c.env),
    logger,
    correlationId: c.get("correlationId"),
  };
}

export async function enrolContextOf(
  c: Context<AppEnv>,
): Promise<EnrolContext & { workspaceId: Id<"ws"> }> {
  const base = await sequencesOf(c);
  return {
    ...base,
    runs: await runsFactory(base.logger),
    baseUrl: apiBaseOf(c),
  };
}
